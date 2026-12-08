use std::time::Instant;

use scylla::{
    client::session::Session,
    response::{PagingState, PagingStateResponse},
    value::Row,
};
use serde_json::Value;

use super::errors::query_error;
use super::metadata::{find_column, load_columns, ColumnMeta};
use super::results::{bind_values, prepare, read_rows, to_json_row};
use super::{PAGE_ROWS, QUOTE};
use crate::drivers::common::{elapsed_ms, parse_list_values};
use crate::error::AppError;
use crate::models::{Column, FilterOperator, QueryResult, TableFilter, TableSort};

const MAX_COUNTED_ROWS: u64 = 100_000;

#[derive(Debug, PartialEq)]
struct FilterClause {
    cql: String,
    values: Vec<String>,
}

pub async fn fetch_rows(
    session: &Session,
    keyspace: &str,
    table: &str,
    filter: Option<&TableFilter>,
    sort: Option<&TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    let has_sort = sort.is_some();

    if has_sort {
        return Err(AppError::InvalidInput(
            "O Cassandra não permite ordenar a tabela por qualquer coluna.".to_string(),
        ));
    }

    let start = Instant::now();
    let metadata = load_columns(session, keyspace, table).await?;
    let clause = build_filter_clause(filter, &metadata)?;
    let select_list = metadata
        .iter()
        .map(|column| QUOTE.identifier(&column.name))
        .collect::<Vec<_>>()
        .join(", ");
    let cql = format!(
        "SELECT {select_list} FROM {}{}",
        QUOTE.qualified(keyspace, table),
        clause.cql
    );
    let page_size = limit as usize;
    let mut remaining_offset = offset;
    let mut rows: Vec<Vec<Value>> = Vec::new();
    let mut has_more = false;

    for_each_row(session, cql, &clause.values, |row| {
        let should_skip = remaining_offset > 0;

        if should_skip {
            remaining_offset -= 1;
            return true;
        }

        let is_full = rows.len() >= page_size;

        if is_full {
            has_more = true;
            return false;
        }

        rows.push(to_json_row(&row));
        true
    })
    .await?;

    let columns = metadata
        .into_iter()
        .map(|column| Column {
            name: column.name,
            type_name: column.type_name,
        })
        .collect();

    Ok(QueryResult {
        columns,
        rows,
        affected_rows: 0,
        elapsed_ms: elapsed_ms(start),
        has_more,
    })
}

pub async fn count_rows(
    session: &Session,
    keyspace: &str,
    table: &str,
    filter: Option<&TableFilter>,
) -> Result<u64, AppError> {
    let metadata = load_columns(session, keyspace, table).await?;
    let clause = build_filter_clause(filter, &metadata)?;
    let first_key = metadata
        .first()
        .map(|column| QUOTE.identifier(&column.name))
        .unwrap_or_default();
    let cql = format!(
        "SELECT {first_key} FROM {}{}",
        QUOTE.qualified(keyspace, table),
        clause.cql
    );
    let mut total = 0;

    for_each_row(session, cql, &clause.values, |_| {
        total += 1;
        total <= MAX_COUNTED_ROWS
    })
    .await?;

    let is_too_large = total > MAX_COUNTED_ROWS;

    if is_too_large {
        return Err(AppError::Query(
            "Tabela grande demais para contar as linhas.".to_string(),
        ));
    }

    Ok(total)
}

async fn for_each_row(
    session: &Session,
    select_cql: String,
    values: &[String],
    mut visit: impl FnMut(Row) -> bool + Send,
) -> Result<(), AppError> {
    let mut prepared = prepare(session, select_cql).await?;
    prepared.set_page_size(PAGE_ROWS as i32);
    let texts: Vec<Option<&str>> = values.iter().map(|value| Some(value.as_str())).collect();
    let bound = bind_values(&prepared, &texts)?;
    let mut paging_state = PagingState::start();

    loop {
        let (result, next) = session
            .execute_single_page(&prepared, &bound, paging_state)
            .await
            .map_err(query_error)?;
        let (_, rows) = read_rows(result)?;

        for row in rows {
            let should_continue = visit(row);

            if !should_continue {
                return Ok(());
            }
        }

        match next {
            PagingStateResponse::HasMorePages { state } => paging_state = state,
            PagingStateResponse::NoMorePages => return Ok(()),
        }
    }
}

fn build_filter_clause(
    filter: Option<&TableFilter>,
    columns: &[ColumnMeta],
) -> Result<FilterClause, AppError> {
    let empty = FilterClause {
        cql: String::new(),
        values: Vec::new(),
    };
    let Some(filter) = filter.filter(|filter| !filter.column.is_empty()) else {
        return Ok(empty);
    };

    find_column(columns, &filter.column)?;

    let quoted = QUOTE.identifier(&filter.column);
    let operator = match filter.operator {
        FilterOperator::Equals => "=",
        FilterOperator::LessThan => "<",
        FilterOperator::LessThanOrEqual => "<=",
        FilterOperator::GreaterThan => ">",
        FilterOperator::GreaterThanOrEqual => ">=",
        FilterOperator::Like => "LIKE",
        FilterOperator::In => "IN",
        _ => {
            return Err(AppError::InvalidInput(
                "O Cassandra não suporta este operador de filtro.".to_string(),
            ))
        }
    };
    let is_list = filter.operator == FilterOperator::In;

    if !is_list {
        return Ok(FilterClause {
            cql: format!(" WHERE {quoted} {operator} ? ALLOW FILTERING"),
            values: vec![filter.value.clone()],
        });
    }

    let values = parse_list_values(&filter.value)?;
    let placeholders = vec!["?"; values.len()].join(", ");

    Ok(FilterClause {
        cql: format!(" WHERE {quoted} {operator} ({placeholders}) ALLOW FILTERING"),
        values,
    })
}

#[cfg(test)]
mod tests {
    use super::super::metadata::{column, PARTITION_KEY};
    use super::*;

    fn filter(operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: "id".to_string(),
            operator,
            value: value.to_string(),
        }
    }

    #[test]
    fn builds_filters_cql_can_run() {
        let columns = [column("id", PARTITION_KEY, 0)];
        let list =
            build_filter_clause(Some(&filter(FilterOperator::In, "1, 2")), &columns).unwrap();
        let single =
            build_filter_clause(Some(&filter(FilterOperator::Equals, "1")), &columns).unwrap();

        assert_eq!(list.cql, " WHERE \"id\" IN (?, ?) ALLOW FILTERING");
        assert_eq!(single.cql, " WHERE \"id\" = ? ALLOW FILTERING");
        assert!(build_filter_clause(Some(&filter(FilterOperator::IsNull, "")), &columns).is_err());
        assert!(build_filter_clause(Some(&filter(FilterOperator::In, " , ")), &columns).is_err());
    }
}
