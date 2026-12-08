use std::time::Instant;

use futures_util::{Stream, TryStreamExt};
use serde_json::Value;
use sqlx::{Column as _, ColumnIndex, Database, Decode, Executor, Pool, Row, Type, TypeInfo};

use crate::drivers::common::elapsed_ms;
use crate::error::AppError;
use crate::models::{Column, QueryResult};

pub struct RowsPage {
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<Value>>,
    pub has_more: bool,
}

impl RowsPage {
    pub fn into_result(self, start: Instant) -> QueryResult {
        QueryResult {
            columns: self.columns,
            rows: self.rows,
            affected_rows: 0,
            elapsed_ms: elapsed_ms(start),
            has_more: self.has_more,
        }
    }
}

pub fn affected_result(affected_rows: u64, start: Instant) -> QueryResult {
    QueryResult {
        columns: Vec::new(),
        rows: Vec::new(),
        affected_rows,
        elapsed_ms: elapsed_ms(start),
        has_more: false,
    }
}

pub async fn read_rows<R, S>(
    mut stream: S,
    limit: usize,
    decode_cell: fn(&R, usize) -> Value,
) -> Result<RowsPage, AppError>
where
    R: Row,
    S: Stream<Item = Result<R, sqlx::Error>> + Unpin,
{
    let mut page = RowsPage {
        columns: Vec::new(),
        rows: Vec::new(),
        has_more: false,
    };

    while let Some(row) = stream.try_next().await? {
        let is_first_row = page.columns.is_empty();

        if is_first_row {
            page.columns = to_model_columns(row.columns());
        }

        let has_reached_limit = page.rows.len() >= limit;

        if has_reached_limit {
            page.has_more = true;
            break;
        }

        page.rows.push(
            (0..row.len())
                .map(|index| decode_cell(&row, index))
                .collect(),
        );
    }

    Ok(page)
}

pub fn text_page<R>(fetched: &[R], columns: Vec<Column>, limit: u32) -> RowsPage
where
    R: Row,
    usize: ColumnIndex<R>,
    String: Type<R::Database> + for<'r> Decode<'r, R::Database>,
{
    let page_size = limit as usize;
    let has_more = fetched.len() > page_size;
    let rows = fetched
        .iter()
        .take(page_size)
        .map(|row| {
            (0..columns.len())
                .map(|index| match row.try_get::<Option<String>, _>(index) {
                    Ok(Some(text)) => Value::String(text),
                    _ => Value::Null,
                })
                .collect()
        })
        .collect();

    RowsPage {
        columns,
        rows,
        has_more,
    }
}

pub async fn describe_columns<DB>(pool: &Pool<DB>, sql: &str) -> Vec<Column>
where
    DB: Database,
    for<'c> &'c mut DB::Connection: Executor<'c, Database = DB>,
{
    match pool.describe(sql).await {
        Ok(described) => to_model_columns(described.columns()),
        Err(_) => Vec::new(),
    }
}

pub fn to_model_columns<C: sqlx::Column>(columns: &[C]) -> Vec<Column> {
    columns
        .iter()
        .map(|column| Column {
            name: column.name().to_string(),
            type_name: column.type_info().name().to_lowercase(),
        })
        .collect()
}

pub fn decode_as<'r, T, R>(row: &'r R, index: usize, convert: impl FnOnce(T) -> Value) -> Value
where
    R: Row,
    T: Decode<'r, R::Database> + Type<R::Database>,
    usize: ColumnIndex<R>,
{
    match row.try_get::<Option<T>, _>(index) {
        Ok(Some(value)) => convert(value),
        Ok(None) => Value::Null,
        Err(_) => unsupported_value(row.column(index).type_info().name()),
    }
}

pub fn unsupported_value(type_name: &str) -> Value {
    Value::String(format!("‹{}›", type_name.to_lowercase()))
}

pub fn json_number(number: f64) -> Value {
    serde_json::Number::from_f64(number).map_or(Value::Null, Value::Number)
}

pub fn float_value(number: f32) -> Value {
    number
        .to_string()
        .parse::<f64>()
        .map_or(Value::Null, json_number)
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
