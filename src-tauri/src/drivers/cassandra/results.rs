use std::collections::HashMap;

use scylla::{
    client::session::Session,
    response::query_result::QueryResult as CqlResult,
    statement::{prepared::PreparedStatement, Consistency, Statement},
    value::{CqlValue, Row},
};
use serde_json::Value;

use super::errors::{display_error, prepare_error, query_error};
use super::values::{from_text, to_json, type_name};
use crate::error::AppError;
use crate::models::Column;

const APPLIED_COLUMN: &str = "[applied]";

pub fn system_statement(cql: impl Into<String>) -> Statement {
    let mut statement = Statement::new(cql);
    statement.set_consistency(Consistency::LocalOne);
    statement
}

pub async fn system_rows(
    session: &Session,
    cql: &str,
    values: &[&str],
) -> Result<Vec<Row>, AppError> {
    let result = session
        .query_unpaged(system_statement(cql), values)
        .await
        .map_err(query_error)?;

    Ok(read_rows(result)?.1)
}

pub async fn prepare(session: &Session, cql: String) -> Result<PreparedStatement, AppError> {
    session.prepare(cql).await.map_err(prepare_error)
}

pub fn bind_values(
    prepared: &PreparedStatement,
    texts: &[Option<&str>],
) -> Result<Vec<Option<CqlValue>>, AppError> {
    prepared
        .get_variable_col_specs()
        .iter()
        .zip(texts)
        .map(|(spec, text)| match text {
            Some(text) => {
                let column_type = spec.typ();
                let is_text = matches!(type_name(column_type).as_str(), "text" | "ascii");
                let should_become_null = text.is_empty() && !is_text;

                if should_become_null {
                    return Ok(None);
                }

                from_text(column_type, text).map(Some)
            }
            None => Ok(None),
        })
        .collect()
}

pub fn read_rows(result: CqlResult) -> Result<(Vec<Column>, Vec<Row>), AppError> {
    let rows_result = result.into_rows_result().map_err(display_error)?;
    let columns = rows_result
        .column_specs()
        .iter()
        .map(|spec| Column {
            name: spec.name().to_string(),
            type_name: type_name(spec.typ()),
        })
        .collect();
    let rows = rows_result
        .rows::<Row>()
        .map_err(display_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(display_error)?;

    Ok((columns, rows))
}

pub fn to_json_row(row: &Row) -> Vec<Value> {
    row.columns
        .iter()
        .map(|value| to_json(value.as_ref()))
        .collect()
}

pub fn text_at(row: &Row, index: usize) -> String {
    match row.columns.get(index) {
        Some(Some(CqlValue::Text(text) | CqlValue::Ascii(text))) => text.clone(),
        _ => String::new(),
    }
}

pub fn options_at(row: &Row, index: usize) -> HashMap<String, String> {
    let Some(Some(CqlValue::Map(entries))) = row.columns.get(index) else {
        return HashMap::new();
    };

    entries
        .iter()
        .filter_map(|(key, value)| Some((key.as_text()?.clone(), value.as_text()?.clone())))
        .collect()
}

pub fn was_applied(result: CqlResult) -> Result<bool, AppError> {
    let (columns, rows) = read_rows(result)?;
    let index = columns
        .iter()
        .position(|column| column.name == APPLIED_COLUMN);
    let value = index.and_then(|index| rows.first()?.columns.get(index)?.as_ref());

    Ok(value.and_then(CqlValue::as_boolean).unwrap_or(false))
}
