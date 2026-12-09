mod connection;
#[cfg(test)]
mod integration_tests;
mod metadata;
mod mutations;
mod query;
mod table_data;

use async_trait::async_trait;
use sqlx::SqlitePool;

use super::common::Quote;
use super::DatabaseDriver;
use crate::error::AppError;
use crate::models::{
    ConnectionParams, Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure,
};

const QUOTE: Quote = Quote('"');

pub struct SqliteDriver {
    pool: SqlitePool,
    file_path: String,
}

impl SqliteDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let pool = connection::open_pool(params).await?;

        Ok(Self {
            pool,
            file_path: params.database.trim().to_string(),
        })
    }
}

#[async_trait]
impl DatabaseDriver for SqliteDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        metadata::server_version(&self.pool).await
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        metadata::database_size(&self.file_path)
    }

    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
        query::execute(&self.pool, sql, limit).await
    }

    async fn list_objects(&self, _schema: &str) -> Result<Vec<SchemaObject>, AppError> {
        metadata::list_objects(&self.pool).await
    }

    async fn fetch_table_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
        sort: Option<&TableSort>,
        limit: u32,
        offset: u32,
    ) -> Result<QueryResult, AppError> {
        table_data::fetch_rows(&self.pool, schema, table, filter, sort, limit, offset).await
    }

    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
    ) -> Result<u64, AppError> {
        table_data::count_rows(&self.pool, schema, table, filter).await
    }

    async fn describe_table(&self, _schema: &str, table: &str) -> Result<TableStructure, AppError> {
        metadata::describe_table(&self.pool, table).await
    }

    async fn get_table_ddl(&self, _schema: &str, table: &str) -> Result<String, AppError> {
        metadata::get_table_ddl(&self.pool, table).await
    }

    async fn get_diagram(&self, _schema: &str, table: &str) -> Result<Diagram, AppError> {
        metadata::get_diagram(&self.pool, table).await
    }

    async fn apply_changes(
        &self,
        schema: &str,
        table: &str,
        changes: &[RowChange],
        inserts: &[RowInsert],
    ) -> Result<u64, AppError> {
        mutations::apply_changes(&self.pool, schema, table, changes, inserts).await
    }

    async fn delete_rows(
        &self,
        schema: &str,
        table: &str,
        rows: &[RowKey],
    ) -> Result<u64, AppError> {
        mutations::delete_rows(&self.pool, schema, table, rows).await
    }

    async fn close(&self) {
        self.pool.close().await;
    }
}
