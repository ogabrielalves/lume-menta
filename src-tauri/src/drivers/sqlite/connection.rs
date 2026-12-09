use std::path::Path;

use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;

use crate::drivers::relational::connection::{pool_error, ACQUIRE_TIMEOUT, MAX_CONNECTIONS};
use crate::error::AppError;
use crate::models::ConnectionParams;

pub async fn open_pool(params: &ConnectionParams) -> Result<SqlitePool, AppError> {
    let path = params.database.trim();
    let has_path = !path.is_empty();

    if !has_path {
        return Err(AppError::Connection(
            "informe o caminho do arquivo SQLite.".to_string(),
        ));
    }

    let is_existing_file = Path::new(path).is_file();

    if !is_existing_file {
        return Err(AppError::Connection(format!(
            "o arquivo {path} não foi encontrado."
        )));
    }

    let options = SqliteConnectOptions::new()
        .filename(path)
        .read_only(params.is_read_only)
        .foreign_keys(true);

    let pool = SqlitePoolOptions::new()
        .max_connections(MAX_CONNECTIONS)
        .acquire_timeout(ACQUIRE_TIMEOUT)
        .connect_with(options)
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to open sqlite database");
            pool_error(error)
        })?;

    sqlx::query("select count(*) from sqlite_master")
        .fetch_one(&pool)
        .await
        .map_err(|_| AppError::Connection("o arquivo não é um banco SQLite válido.".to_string()))?;

    Ok(pool)
}
