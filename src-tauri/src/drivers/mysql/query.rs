use std::time::Instant;

use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};
use serde_json::{json, Value};
use sqlx::mysql::MySqlRow;
use sqlx::{Column as _, MySqlPool, Row, TypeInfo};

use crate::drivers::relational::rows::{
    affected_result, decode_as, describe_columns, float_value, hex, json_number, read_rows,
    unsupported_value,
};
use crate::drivers::relational::statements::is_row_returning;
use crate::error::AppError;
use crate::models::QueryResult;

pub async fn execute(pool: &MySqlPool, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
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

fn decode_cell(row: &MySqlRow, index: usize) -> Value {
    match row.column(index).type_info().name() {
        "BOOLEAN" => decode_as::<bool, _>(row, index, Value::Bool),
        "TINYINT" => decode_as::<i8, _>(row, index, |v| json!(v)),
        "TINYINT UNSIGNED" => decode_as::<u8, _>(row, index, |v| json!(v)),
        "SMALLINT" => decode_as::<i16, _>(row, index, |v| json!(v)),
        "SMALLINT UNSIGNED" | "YEAR" => decode_as::<u16, _>(row, index, |v| json!(v)),
        "MEDIUMINT" | "INT" => decode_as::<i32, _>(row, index, |v| json!(v)),
        "MEDIUMINT UNSIGNED" | "INT UNSIGNED" => decode_as::<u32, _>(row, index, |v| json!(v)),
        "BIGINT" => decode_as::<i64, _>(row, index, |v| json!(v)),
        "BIGINT UNSIGNED" | "BIT" => decode_as::<u64, _>(row, index, |v| json!(v)),
        "FLOAT" => decode_as::<f32, _>(row, index, float_value),
        "DOUBLE" => decode_as::<f64, _>(row, index, json_number),
        "DECIMAL" => {
            decode_as::<rust_decimal::Decimal, _>(row, index, |v| Value::String(v.to_string()))
        }
        "CHAR" | "VARCHAR" | "TEXT" | "TINYTEXT" | "MEDIUMTEXT" | "LONGTEXT" | "ENUM" | "SET" => {
            decode_as::<String, _>(row, index, Value::String)
        }
        "TIMESTAMP" => decode_as::<DateTime<Utc>, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f").to_string())
        }),
        "DATETIME" => decode_as::<NaiveDateTime, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f").to_string())
        }),
        "DATE" => decode_as::<NaiveDate, _>(row, index, |v| Value::String(v.to_string())),
        "TIME" => decode_as::<NaiveTime, _>(row, index, |v| {
            Value::String(v.format("%H:%M:%S%.3f").to_string())
        }),
        "JSON" => decode_as::<Value, _>(row, index, |v| v),
        "BINARY" | "VARBINARY" | "BLOB" | "TINYBLOB" | "MEDIUMBLOB" | "LONGBLOB" => {
            decode_as::<Vec<u8>, _>(row, index, |v| Value::String(format!("0x{}", hex(&v))))
        }
        other => unsupported_value(other),
    }
}
