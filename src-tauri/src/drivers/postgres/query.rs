use std::time::Instant;

use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};
use serde_json::{json, Value};
use sqlx::postgres::PgRow;
use sqlx::{Column as _, PgPool, Row, TypeInfo};

use crate::drivers::relational::rows::{
    affected_result, decode_as, describe_columns, float_value, hex, json_number, read_rows,
    unsupported_value,
};
use crate::drivers::relational::statements::is_row_returning;
use crate::error::AppError;
use crate::models::QueryResult;

pub async fn execute(pool: &PgPool, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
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

fn decode_cell(row: &PgRow, index: usize) -> Value {
    match row.column(index).type_info().name() {
        "BOOL" => decode_as::<bool, _>(row, index, Value::Bool),
        "INT2" => decode_as::<i16, _>(row, index, |v| json!(v)),
        "INT4" => decode_as::<i32, _>(row, index, |v| json!(v)),
        "INT8" => decode_as::<i64, _>(row, index, |v| json!(v)),
        "FLOAT4" => decode_as::<f32, _>(row, index, float_value),
        "FLOAT8" => decode_as::<f64, _>(row, index, json_number),
        "NUMERIC" => {
            decode_as::<rust_decimal::Decimal, _>(row, index, |v| Value::String(v.to_string()))
        }
        "TEXT" | "VARCHAR" | "BPCHAR" | "NAME" | "CITEXT" => {
            decode_as::<String, _>(row, index, Value::String)
        }
        "UUID" => decode_as::<uuid::Uuid, _>(row, index, |v| Value::String(v.to_string())),
        "TIMESTAMPTZ" => decode_as::<DateTime<Utc>, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f%:z").to_string())
        }),
        "TIMESTAMP" => decode_as::<NaiveDateTime, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f").to_string())
        }),
        "DATE" => decode_as::<NaiveDate, _>(row, index, |v| Value::String(v.to_string())),
        "TIME" => decode_as::<NaiveTime, _>(row, index, |v| {
            Value::String(v.format("%H:%M:%S%.3f").to_string())
        }),
        "JSON" | "JSONB" => decode_as::<Value, _>(row, index, |v| v),
        "BYTEA" => {
            decode_as::<Vec<u8>, _>(row, index, |v| Value::String(format!("\\x{}", hex(&v))))
        }
        "_TEXT" | "_VARCHAR" => decode_as::<Vec<String>, _>(row, index, |v| json!(v)),
        "_INT2" => decode_as::<Vec<i16>, _>(row, index, |v| json!(v)),
        "_INT4" => decode_as::<Vec<i32>, _>(row, index, |v| json!(v)),
        "_INT8" => decode_as::<Vec<i64>, _>(row, index, |v| json!(v)),
        "_BOOL" => decode_as::<Vec<bool>, _>(row, index, |v| json!(v)),
        "_UUID" => decode_as::<Vec<uuid::Uuid>, _>(row, index, |v| {
            Value::Array(v.iter().map(|id| Value::String(id.to_string())).collect())
        }),
        other => unsupported_value(other),
    }
}
