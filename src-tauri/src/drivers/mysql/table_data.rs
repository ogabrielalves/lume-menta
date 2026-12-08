use std::time::Instant;

use sqlx::mysql::MySqlArguments;
use sqlx::{MySql, MySqlPool, Row};

use super::QUOTE;
use crate::drivers::common::{parse_list_values, table_not_found, unknown_column};
use crate::drivers::relational::rows::text_page;
use crate::drivers::relational::statements::{build_count_sql, build_order_clause, page_clause};
use crate::error::AppError;
use crate::models::{Column, FilterOperator, QueryResult, TableFilter, TableSort};

const FIELDS_SQL: &str = "select cast(column_name as char), cast(data_type as char) \
    from information_schema.columns where table_schema = ? and table_name = ? \
    order by ordinal_position";

const BINARY_TYPES: [&str; 6] = [
    "binary",
    "varbinary",
    "blob",
    "tinyblob",
    "mediumblob",
    "longblob",
];

#[derive(Debug, PartialEq)]
struct FilterClause {
    sql: String,
    binds: Vec<String>,
}

type FilterQuery<'q> = sqlx::query::Query<'q, MySql, MySqlArguments>;

pub async fn count_rows(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
    filter: Option<&TableFilter>,
) -> Result<u64, AppError> {
    let column_names: Vec<String> = load_fields(pool, schema, table)
        .await?
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    let clause = build_filter_clause(filter, &column_names)?;
    let sql = build_count_sql(QUOTE, schema, table, &clause.sql);
    let total: i64 = bind_filter(sqlx::query(&sql), clause.binds)
        .fetch_one(pool)
        .await?
        .try_get(0)?;

    Ok(u64::try_from(total).unwrap_or(0))
}

pub async fn fetch_rows(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
    filter: Option<&TableFilter>,
    sort: Option<&TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let fields = load_fields(pool, schema, table).await?;
    let has_columns = !fields.is_empty();

    if !has_columns {
        return Err(table_not_found(schema, table));
    }

    let column_names: Vec<String> = fields.iter().map(|(name, _)| name.clone()).collect();
    let clause = build_filter_clause(filter, &column_names)?;
    let order_sql = build_order_clause(QUOTE, schema, table, sort, &column_names)?;
    let sql = build_select_sql(
        schema,
        table,
        &fields,
        &clause.sql,
        &order_sql,
        limit,
        offset,
    );
    let fetched = bind_filter(sqlx::query(&sql), clause.binds)
        .fetch_all(pool)
        .await?;
    let columns = fields
        .into_iter()
        .map(|(name, type_name)| Column { name, type_name })
        .collect();

    Ok(text_page(&fetched, columns, limit).into_result(start))
}

async fn load_fields(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
) -> Result<Vec<(String, String)>, AppError> {
    let fields = sqlx::query_as(FIELDS_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    Ok(fields)
}

fn bind_filter(query: FilterQuery<'_>, binds: Vec<String>) -> FilterQuery<'_> {
    binds
        .into_iter()
        .fold(query, |query, value| query.bind(value))
}

fn build_filter_clause(
    filter: Option<&TableFilter>,
    column_names: &[String],
) -> Result<FilterClause, AppError> {
    let empty = FilterClause {
        sql: String::new(),
        binds: Vec::new(),
    };

    let Some(filter) = filter else {
        return Ok(empty);
    };

    let has_column = !filter.column.is_empty();

    if !has_column {
        return Ok(empty);
    }

    let is_known_column = column_names.contains(&filter.column);

    if !is_known_column {
        return Err(unknown_column(&filter.column));
    }

    let quoted = QUOTE.identifier(&filter.column);
    let as_text = format!("CAST({quoted} AS CHAR)");
    let text_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {as_text} {operator} ?"),
        binds: vec![filter.value.clone()],
    };
    let lowered_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE LOWER({as_text}) {operator} LOWER(?)"),
        binds: vec![filter.value.clone()],
    };
    let direct_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator} ?"),
        binds: vec![filter.value.clone()],
    };
    let null_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator}"),
        binds: Vec::new(),
    };

    let clause = match filter.operator {
        FilterOperator::Equals => text_clause("="),
        FilterOperator::NotEquals => text_clause("<>"),
        FilterOperator::Like => text_clause("LIKE"),
        FilterOperator::NotLike => text_clause("NOT LIKE"),
        FilterOperator::Ilike => lowered_clause("LIKE"),
        FilterOperator::NotIlike => lowered_clause("NOT LIKE"),
        FilterOperator::LessThan => direct_clause("<"),
        FilterOperator::LessThanOrEqual => direct_clause("<="),
        FilterOperator::GreaterThan => direct_clause(">"),
        FilterOperator::GreaterThanOrEqual => direct_clause(">="),
        FilterOperator::In | FilterOperator::NotIn => {
            let values = parse_list_values(&filter.value)?;
            let is_in = filter.operator == FilterOperator::In;
            let operator = if is_in { "IN" } else { "NOT IN" };
            let placeholders = vec!["?"; values.len()].join(", ");

            FilterClause {
                sql: format!(" WHERE {as_text} {operator} ({placeholders})"),
                binds: values,
            }
        }
        FilterOperator::IsNull => null_clause("IS NULL"),
        FilterOperator::IsNotNull => null_clause("IS NOT NULL"),
    };

    Ok(clause)
}

fn select_expression(name: &str, data_type: &str) -> String {
    let quoted = QUOTE.identifier(name);
    let lowered = data_type.to_ascii_lowercase();
    let is_binary = BINARY_TYPES.contains(&lowered.as_str());

    if is_binary {
        return format!("CONCAT('0x', LOWER(HEX({quoted}))) AS {quoted}");
    }

    match lowered.as_str() {
        "bit" => format!("CAST({quoted} + 0 AS CHAR) AS {quoted}"),
        "geometry" | "point" | "linestring" | "polygon" => {
            format!("ST_AsText({quoted}) AS {quoted}")
        }
        _ => format!("CAST({quoted} AS CHAR) AS {quoted}"),
    }
}

fn build_select_sql(
    schema: &str,
    table: &str,
    fields: &[(String, String)],
    filter_sql: &str,
    order_sql: &str,
    limit: u32,
    offset: u32,
) -> String {
    let select_list = fields
        .iter()
        .map(|(name, data_type)| select_expression(name, data_type))
        .collect::<Vec<_>>()
        .join(", ");

    format!(
        "SELECT {select_list} FROM {}{filter_sql}{order_sql}{}",
        QUOTE.qualified(schema, table),
        page_clause(limit, offset)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: column.to_string(),
            operator,
            value: value.to_string(),
        }
    }

    #[test]
    fn builds_equality_filter_on_text_cast() {
        let clause = build_filter_clause(
            Some(&filter("name", FilterOperator::Equals, "ana")),
            &names(&["id", "name"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE CAST(`name` AS CHAR) = ?");
        assert_eq!(clause.binds, vec!["ana".to_string()]);
    }

    #[test]
    fn builds_case_insensitive_like_with_lowered_sides() {
        let clause = build_filter_clause(
            Some(&filter("name", FilterOperator::Ilike, "AN%")),
            &names(&["name"]),
        )
        .unwrap();

        assert_eq!(
            clause.sql,
            " WHERE LOWER(CAST(`name` AS CHAR)) LIKE LOWER(?)"
        );
    }

    #[test]
    fn builds_in_filter_with_one_placeholder_per_value() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::In, "1, 2,3")),
            &names(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE CAST(`id` AS CHAR) IN (?, ?, ?)");
        assert_eq!(clause.binds, names(&["1", "2", "3"]));
    }

    #[test]
    fn rejects_in_filter_without_values() {
        let result = build_filter_clause(
            Some(&filter("id", FilterOperator::In, " , ")),
            &names(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn rejects_unknown_filter_column() {
        let result = build_filter_clause(
            Some(&filter("nope", FilterOperator::IsNull, "")),
            &names(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn builds_null_filter_without_binds() {
        let clause = build_filter_clause(
            Some(&filter("name", FilterOperator::IsNotNull, "")),
            &names(&["name"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE `name` IS NOT NULL");
        assert!(clause.binds.is_empty());
    }

    #[test]
    fn selects_binary_columns_as_hex_and_others_as_text() {
        assert_eq!(
            select_expression("data", "varbinary"),
            "CONCAT('0x', LOWER(HEX(`data`))) AS `data`"
        );
        assert_eq!(
            select_expression("created_at", "datetime"),
            "CAST(`created_at` AS CHAR) AS `created_at`"
        );
    }

    #[test]
    fn builds_paged_select_with_one_extra_row() {
        let fields = vec![("id".to_string(), "int".to_string())];
        let sql = build_select_sql(
            "shop",
            "users",
            &fields,
            "",
            " ORDER BY `shop`.`users`.`id` ASC",
            100,
            200,
        );

        assert_eq!(
            sql,
            "SELECT CAST(`id` AS CHAR) AS `id` FROM `shop`.`users` ORDER BY `shop`.`users`.`id` ASC LIMIT 101 OFFSET 200"
        );
    }
}
