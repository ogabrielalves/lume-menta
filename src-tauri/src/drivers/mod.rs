mod cassandra;
mod common;
mod mongodb;
mod mysql;
mod postgres;
mod relational;
mod sqlite;

use std::sync::Arc;

use async_trait::async_trait;

use crate::error::AppError;
use crate::models::{
    ConnectionParams, Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure,
};

pub use cassandra::CassandraDriver;
pub use mongodb::MongoDriver;
pub use mysql::MySqlDriver;
pub use postgres::PostgresDriver;
pub use sqlite::SqliteDriver;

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
    async fn select_database(&self, _database: &str) -> Result<(), AppError> {
        Err(AppError::InvalidInput(
            "Esta conexão não permite trocar de banco.".to_string(),
        ))
    }
}

const POSTGRES_ENGINE: &str = "postgresql";
const MYSQL_ENGINE: &str = "mysql";
const CASSANDRA_ENGINE: &str = "cassandra";
const SQLITE_ENGINE: &str = "sqlite";
const MONGODB_ENGINE: &str = "mongodb";

pub fn ensure_supported(engine: &str) -> Result<(), AppError> {
    let supported_engines = [
        POSTGRES_ENGINE,
        MYSQL_ENGINE,
        CASSANDRA_ENGINE,
        SQLITE_ENGINE,
        MONGODB_ENGINE,
    ];
    let is_supported = supported_engines.contains(&engine);

    if is_supported {
        return Ok(());
    }

    Err(AppError::InvalidInput(format!(
        "O driver de {engine} ainda não está disponível. Por enquanto conectam PostgreSQL, MySQL, Cassandra, SQLite e MongoDB."
    )))
}

pub fn is_file_based(engine: &str) -> bool {
    engine == SQLITE_ENGINE
}

pub async fn connect(params: &ConnectionParams) -> Result<Arc<dyn DatabaseDriver>, AppError> {
    ensure_supported(&params.engine)?;

    match params.engine.as_str() {
        MYSQL_ENGINE => Ok(Arc::new(MySqlDriver::connect(params).await?)),
        CASSANDRA_ENGINE => Ok(Arc::new(CassandraDriver::connect(params).await?)),
        SQLITE_ENGINE => Ok(Arc::new(SqliteDriver::connect(params).await?)),
        MONGODB_ENGINE => Ok(Arc::new(MongoDriver::connect(params).await?)),
        _ => Ok(Arc::new(PostgresDriver::connect(params).await?)),
    }
}
