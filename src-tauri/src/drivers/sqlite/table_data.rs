use std::time::Instant;

use sqlx::sqlite::SqliteArguments;
use sqlx::{Row, Sqlite, SqlitePool};

use super::metadata::load_columns;
use super::QUOTE;
use crate::drivers::common::{parse_list_values, table_not_found, unknown_column};
use crate::drivers::relational::rows::text_page;
use crate::drivers::relational::statements::{build_count_sql, build_order_clause, page_clause};
use crate::error::AppError;
use crate::models::{Column, FilterOperator, QueryResult, TableFilter, TableSort};

#[derive(Debug, PartialEq)]
struct FilterClause {
    sql: String,
    binds: Vec<String>,
}

type FilterQuery<'q> = sqlx::query::Query<'q, Sqlite, SqliteArguments<'q>>;

pub async fn count_rows(
    pool: &SqlitePool,
    schema: &str,
    table: &str,
    filter: Option<&TableFilter>,
) -> Result<u64, AppError> {
    let columns = load_columns(pool, table).await?;
    let column_names: Vec<String> = columns.into_iter().map(|column| column.name).collect();
    let clause = build_filter_clause(filter, &column_names)?;
    let sql = build_count_sql(QUOTE, schema, table, &clause.sql);
    let total: i64 = bind_filter(sqlx::query(&sql), clause.binds)
        .fetch_one(pool)
        .await?
        .try_get(0)?;

    Ok(u64::try_from(total).unwrap_or(0))
}

pub async fn fetch_rows(
    pool: &SqlitePool,
    schema: &str,
    table: &str,
    filter: Option<&TableFilter>,
    sort: Option<&TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let fields = load_columns(pool, table).await?;
    let has_columns = !fields.is_empty();

    if !has_columns {
        return Err(table_not_found(schema, table));
    }

    let column_names: Vec<String> = fields.iter().map(|field| field.name.clone()).collect();
    let clause = build_filter_clause(filter, &column_names)?;
    let order_sql = build_order_clause(QUOTE, schema, table, sort, &column_names)?;
    let sql = build_select_sql(
        schema,
        table,
        &column_names,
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
        .map(|field| Column {
            name: field.name,
            type_name: field.type_name,
        })
        .collect();

    Ok(text_page(&fetched, columns, limit).into_result(start))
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
    let as_text = format!("CAST({quoted} AS TEXT)");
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

fn select_expression(name: &str) -> String {
    let quoted = QUOTE.identifier(name);

    format!(
        "CASE WHEN typeof({quoted}) = 'blob' THEN '0x' || lower(hex({quoted})) \
        ELSE CAST({quoted} AS TEXT) END AS {quoted}"
    )
}

fn build_select_sql(
    schema: &str,
    table: &str,
    column_names: &[String],
    filter_sql: &str,
    order_sql: &str,
    limit: u32,
    offset: u32,
) -> String {
    let select_list = column_names
        .iter()
        .map(|name| select_expression(name))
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
            Some(&filter("name", FilterOperator::Equals, "Rex")),
            &names(&["name"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE CAST(\"name\" AS TEXT) = ?");
        assert_eq!(clause.binds, names(&["Rex"]));
    }

    #[test]
    fn builds_in_filter_with_one_placeholder_per_value() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::In, "1, 2")),
            &names(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE CAST(\"id\" AS TEXT) IN (?, ?)");
        assert_eq!(clause.binds, names(&["1", "2"]));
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
    fn selects_every_column_as_text_and_blobs_as_hex() {
        assert!(select_expression("data").contains("lower(hex(\"data\"))"));
        assert!(select_expression("data").ends_with("AS \"data\""));
    }

    #[test]
    fn builds_paged_select_with_one_extra_row() {
        let sql = build_select_sql("main", "pets", &names(&["id"]), "", "", 100, 200);

        assert!(sql.contains("FROM \"main\".\"pets\" LIMIT 101 OFFSET 200"));
    }
}
