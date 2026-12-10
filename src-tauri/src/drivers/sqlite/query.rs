use std::time::Instant;

use serde_json::{json, Value};
use sqlx::sqlite::SqliteRow;
use sqlx::{Column as _, Row, SqlitePool, TypeInfo};

use crate::drivers::relational::rows::{
    affected_result, describe_columns, hex, json_number, read_rows,
};
use crate::drivers::relational::statements::is_row_returning;
use crate::error::AppError;
use crate::models::QueryResult;

pub async fn execute(pool: &SqlitePool, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let is_command = !is_row_returning(sql);

    if is_command {
        let done = sqlx::raw_sql(sql).execute(pool).await?;
        return Ok(affected_result(done.rows_affected(), start));
    }

    let mut page = read_rows(sqlx::query(sql).fetch(pool), limit, decode_cell).await?;
    let has_no_rows = page.rows.is_empty();

    if has_no_rows {
        page.columns = describe_columns(pool, sql).await;
    }

    Ok(page.into_result(start))
}

fn decode_cell(row: &SqliteRow, index: usize) -> Value {
    if let Ok(value) = row.try_get::<Option<i64>, _>(index) {
        return value.map_or(Value::Null, |number| json!(number));
    }

    if let Ok(value) = row.try_get::<Option<f64>, _>(index) {
        return value.map_or(Value::Null, json_number);
    }

    if let Ok(value) = row.try_get::<Option<String>, _>(index) {
        return value.map_or(Value::Null, Value::String);
    }

    if let Ok(value) = row.try_get::<Option<Vec<u8>>, _>(index) {
        return value.map_or(Value::Null, |bytes| {
            Value::String(format!("0x{}", hex(&bytes)))
        });
    }

    let type_name = row.column(index).type_info().name().to_lowercase();

    Value::String(format!("‹{type_name}›"))
}
