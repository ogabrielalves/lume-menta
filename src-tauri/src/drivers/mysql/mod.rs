mod connection;
#[cfg(test)]
mod integration_tests;
mod metadata;
mod mutations;
mod query;
mod table_data;

use async_trait::async_trait;
use sqlx::MySqlPool;

use super::common::Quote;
use super::DatabaseDriver;
use crate::error::AppError;
use crate::models::{
    ConnectionParams, Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure,
};

const QUOTE: Quote = Quote('`');

pub struct MySqlDriver {
    pool: MySqlPool,
    selected_database: connection::SelectedDatabase,
}

impl MySqlDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let selected_database = connection::SelectedDatabase::default();
        let pool = connection::open_pool(params, &selected_database).await?;

        Ok(Self {
            pool,
            selected_database,
        })
    }
}

#[async_trait]
impl DatabaseDriver for MySqlDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        metadata::server_version(&self.pool).await
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        metadata::database_size(&self.pool).await
    }

    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
        query::execute(&self.pool, sql, limit).await
    }

    async fn list_objects(&self, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
        metadata::list_objects(&self.pool, schema).await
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

    async fn describe_table(&self, schema: &str, table: &str) -> Result<TableStructure, AppError> {
        metadata::describe_table(&self.pool, schema, table).await
    }

    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError> {
        metadata::get_table_ddl(&self.pool, schema, table).await
    }

    async fn get_diagram(&self, schema: &str, table: &str) -> Result<Diagram, AppError> {
        metadata::get_diagram(&self.pool, schema, table).await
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

    async fn select_database(&self, database: &str) -> Result<(), AppError> {
        let mut pooled = self.pool.acquire().await?;
        connection::switch_database(&mut pooled, database).await?;
        *self.selected_database.write().await = database.to_string();

        Ok(())
    }

    async fn close(&self) {
        self.pool.close().await;
    }
}
