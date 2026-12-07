mod mysql;
mod postgres;

use std::sync::Arc;

use async_trait::async_trait;

use crate::error::AppError;
use crate::models::{
    ConnectionParams, Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure,
};

pub use mysql::MySqlDriver;
pub use postgres::PostgresDriver;

#[async_trait]
pub trait DatabaseDriver: Send + Sync {
    async fn server_version(&self) -> Result<String, AppError>;
    async fn database_size(&self) -> Result<u64, AppError>;
    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError>;
    async fn list_objects(&self, schema: &str) -> Result<Vec<SchemaObject>, AppError>;
    async fn fetch_table_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
        sort: Option<&TableSort>,
        limit: u32,
        offset: u32,
    ) -> Result<QueryResult, AppError>;
    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
    ) -> Result<u64, AppError>;
    async fn describe_table(&self, schema: &str, table: &str) -> Result<TableStructure, AppError>;
    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError>;
    async fn get_diagram(&self, schema: &str, table: &str) -> Result<Diagram, AppError>;
    async fn apply_changes(
        &self,
        schema: &str,
        table: &str,
        changes: &[RowChange],
        inserts: &[RowInsert],
    ) -> Result<u64, AppError>;
    async fn delete_rows(
        &self,
        schema: &str,
        table: &str,
        rows: &[RowKey],
    ) -> Result<u64, AppError>;
    async fn close(&self);
}

const POSTGRES_ENGINE: &str = "postgresql";
const MYSQL_ENGINE: &str = "mysql";

pub fn ensure_supported(engine: &str) -> Result<(), AppError> {
    let is_supported = engine == POSTGRES_ENGINE || engine == MYSQL_ENGINE;

    if is_supported {
        return Ok(());
    }

    Err(AppError::InvalidInput(format!(
        "O driver de {engine} ainda não está disponível. Por enquanto só PostgreSQL e MySQL conectam."
    )))
}

pub async fn connect(params: &ConnectionParams) -> Result<Arc<dyn DatabaseDriver>, AppError> {
    ensure_supported(&params.engine)?;
    let is_mysql = params.engine == MYSQL_ENGINE;

    if is_mysql {
        let driver = MySqlDriver::connect(params).await?;
        return Ok(Arc::new(driver));
    }

    let driver = PostgresDriver::connect(params).await?;
    Ok(Arc::new(driver))
}
