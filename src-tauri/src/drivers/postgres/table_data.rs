use std::time::Instant;

use sqlx::postgres::PgArguments;
use sqlx::{PgPool, Postgres, Row};

use super::metadata::load_columns;
use super::QUOTE;
use crate::drivers::common::{parse_list_values, table_not_found, unknown_column};
use crate::drivers::relational::rows::text_page;
use crate::drivers::relational::statements::{build_count_sql, build_order_clause, page_clause};
use crate::error::AppError;
use crate::models::{Column, FilterOperator, QueryResult, TableFilter, TableSort};

const FIELDS_SQL: &str =
    "select column_name::text, udt_name::text from information_schema.columns \
    where table_schema = $1 and table_name = $2 order by ordinal_position";

#[derive(Debug, PartialEq)]
enum FilterBind {
    Text(String),
    List(Vec<String>),
}

#[derive(Debug, PartialEq)]
struct FilterClause {
    sql: String,
    bind: Option<FilterBind>,
}

type FilterQuery<'q> = sqlx::query::Query<'q, Postgres, PgArguments>;

pub async fn count_rows(
    pool: &PgPool,
    schema: &str,
    table: &str,
    filter: Option<&TableFilter>,
) -> Result<u64, AppError> {
    let typed_columns: Vec<(String, String)> = load_columns(pool, schema, table)
        .await?
        .into_iter()
        .map(|column| (column.name, column.type_name))
        .collect();
    let clause = build_filter_clause(filter, &typed_columns)?;
    let sql = build_count_sql(QUOTE, schema, table, &clause.sql);
    let total: i64 = bind_filter(sqlx::query(&sql), clause.bind)
        .fetch_one(pool)
        .await?
        .try_get(0)?;

    Ok(u64::try_from(total).unwrap_or(0))
}

pub async fn fetch_rows(
    pool: &PgPool,
    schema: &str,
    table: &str,
    filter: Option<&TableFilter>,
    sort: Option<&TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let fields: Vec<(String, String)> = sqlx::query_as(FIELDS_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;
    let has_columns = !fields.is_empty();

    if !has_columns {
        return Err(table_not_found(schema, table));
    }

    let column_names: Vec<String> = fields.iter().map(|(name, _)| name.clone()).collect();
    let clause = build_filter_clause(filter, &fields)?;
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
    let fetched = bind_filter(sqlx::query(&sql), clause.bind)
        .fetch_all(pool)
        .await?;
    let columns = fields
        .into_iter()
        .map(|(name, type_name)| Column { name, type_name })
        .collect();

    Ok(text_page(&fetched, columns, limit).into_result(start))
}

fn bind_filter(query: FilterQuery<'_>, bind: Option<FilterBind>) -> FilterQuery<'_> {
    match bind {
        Some(FilterBind::Text(value)) => query.bind(value),
        Some(FilterBind::List(values)) => query.bind(values),
        None => query,
    }
}

fn build_filter_clause(
    filter: Option<&TableFilter>,
    columns: &[(String, String)],
) -> Result<FilterClause, AppError> {
    let empty = FilterClause {
        sql: String::new(),
        bind: None,
    };

    let Some(filter) = filter else {
        return Ok(empty);
    };

    let has_column = !filter.column.is_empty();

    if !has_column {
        return Ok(empty);
    }

    let Some((_, type_name)) = columns.iter().find(|(name, _)| *name == filter.column) else {
        return Err(unknown_column(&filter.column));
    };

    let quoted = QUOTE.identifier(&filter.column);
    let as_text = format!("{quoted}::text");
    let text_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {as_text} {operator} $1"),
        bind: Some(FilterBind::Text(filter.value.clone())),
    };
    let typed_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator} $1::{type_name}"),
        bind: Some(FilterBind::Text(filter.value.clone())),
    };
    let null_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator}"),
        bind: None,
    };

    let clause = match filter.operator {
        FilterOperator::Equals => text_clause("="),
        FilterOperator::NotEquals => text_clause("<>"),
        FilterOperator::Like => text_clause("LIKE"),
        FilterOperator::NotLike => text_clause("NOT LIKE"),
        FilterOperator::Ilike => text_clause("ILIKE"),
        FilterOperator::NotIlike => text_clause("NOT ILIKE"),
        FilterOperator::LessThan => typed_clause("<"),
        FilterOperator::LessThanOrEqual => typed_clause("<="),
        FilterOperator::GreaterThan => typed_clause(">"),
        FilterOperator::GreaterThanOrEqual => typed_clause(">="),
        FilterOperator::In | FilterOperator::NotIn => {
            let values = parse_list_values(&filter.value)?;
            let is_in = filter.operator == FilterOperator::In;
            let sql = if is_in {
                format!(" WHERE {as_text} = ANY($1)")
            } else {
                format!(" WHERE {as_text} <> ALL($1)")
            };

            FilterClause {
                sql,
                bind: Some(FilterBind::List(values)),
            }
        }
        FilterOperator::IsNull => null_clause("IS NULL"),
        FilterOperator::IsNotNull => null_clause("IS NOT NULL"),
    };

    Ok(clause)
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
        .map(|name| {
            let quoted = QUOTE.identifier(name);
            format!("{quoted}::text AS {quoted}")
        })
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

    fn typed(values: &[&str]) -> Vec<(String, String)> {
        values
            .iter()
            .map(|value| (value.to_string(), "integer".to_string()))
            .collect()
    }

    fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: column.to_string(),
            operator,
            value: value.to_string(),
        }
    }

    fn clause_for(column: &str, operator: FilterOperator, value: &str) -> FilterClause {
        build_filter_clause(Some(&filter(column, operator, value)), &typed(&["id"])).unwrap()
    }

    #[test]
    fn ignores_missing_filter() {
        let clause = build_filter_clause(None, &typed(&["id"])).unwrap();

        assert_eq!(clause.sql, "");
        assert_eq!(clause.bind, None);
    }

    #[test]
    fn ignores_filter_without_column() {
        assert_eq!(clause_for("", FilterOperator::Equals, "1").sql, "");
    }

    #[test]
    fn rejects_unknown_filter_column() {
        let result = build_filter_clause(
            Some(&filter("nope", FilterOperator::Equals, "1")),
            &typed(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn builds_equals_clause_with_bound_value() {
        let clause = clause_for("id", FilterOperator::Equals, "7");

        assert_eq!(clause.sql, " WHERE \"id\"::text = $1");
        assert_eq!(clause.bind, Some(FilterBind::Text("7".to_string())));
    }

    #[test]
    fn builds_null_clauses_without_bind() {
        let is_null = clause_for("id", FilterOperator::IsNull, "");
        let is_not_null = clause_for("id", FilterOperator::IsNotNull, "");

        assert_eq!(is_null.sql, " WHERE \"id\" IS NULL");
        assert_eq!(is_null.bind, None);
        assert_eq!(is_not_null.sql, " WHERE \"id\" IS NOT NULL");
    }

    #[test]
    fn builds_not_equals_and_like_clauses() {
        assert_eq!(
            clause_for("id", FilterOperator::NotEquals, "7").sql,
            " WHERE \"id\"::text <> $1"
        );
        assert_eq!(
            clause_for("id", FilterOperator::NotIlike, "a%").sql,
            " WHERE \"id\"::text NOT ILIKE $1"
        );
    }

    #[test]
    fn casts_comparison_to_the_column_type() {
        assert_eq!(
            clause_for("id", FilterOperator::GreaterThanOrEqual, "10").sql,
            " WHERE \"id\" >= $1::integer"
        );
    }

    #[test]
    fn splits_in_list_values() {
        let clause = clause_for("id", FilterOperator::In, " 1, 2 ,,3 ");

        assert_eq!(clause.sql, " WHERE \"id\"::text = ANY($1)");
        assert_eq!(
            clause.bind,
            Some(FilterBind::List(vec!["1".into(), "2".into(), "3".into()]))
        );
    }

    #[test]
    fn rejects_empty_in_list() {
        let result = build_filter_clause(
            Some(&filter("id", FilterOperator::NotIn, " , ")),
            &typed(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn builds_select_with_extra_row_for_has_more() {
        let sql = build_select_sql(
            "public",
            "users",
            &names(&["id", "name"]),
            "",
            "",
            1000,
            2000,
        );

        assert_eq!(
            sql,
            "SELECT \"id\"::text AS \"id\", \"name\"::text AS \"name\" FROM \"public\".\"users\" LIMIT 1001 OFFSET 2000"
        );
    }
}
