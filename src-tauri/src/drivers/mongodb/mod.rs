mod connection;
#[cfg(test)]
mod integration_tests;
mod metadata;
mod mutations;
mod query;
mod shell;
mod table_data;
mod values;

use async_trait::async_trait;
use mongodb::{Client, Database};

use super::DatabaseDriver;
use crate::error::AppError;
use crate::models::{
    ConnectionParams, Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure,
};

pub struct MongoDriver {
    client: Client,
    default_database: String,
    is_read_only: bool,
}

impl MongoDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let client = connection::open_client(params).await?;

        Ok(Self {
            client,
            default_database: params.database.trim().to_string(),
            is_read_only: params.is_read_only,
        })
    }

    fn database(&self, schema: &str) -> Database {
        let has_schema = !schema.is_empty();
        let name = if has_schema {
            schema
        } else {
            &self.default_database
        };

        self.client.database(name)
    }
}

#[async_trait]
impl DatabaseDriver for MongoDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        metadata::server_version(&self.database("")).await
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        metadata::database_size(&self.database("")).await
    }

    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
        query::execute(&self.database(""), self.is_read_only, sql, limit).await
    }

    async fn list_objects(&self, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
        metadata::list_objects(&self.database(schema)).await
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
        table_data::fetch_rows(&self.database(schema), table, filter, sort, limit, offset).await
    }

    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
    ) -> Result<u64, AppError> {
        table_data::count_rows(&self.database(schema), table, filter).await
    }

    async fn describe_table(&self, schema: &str, table: &str) -> Result<TableStructure, AppError> {
        metadata::describe_table(&self.database(schema), table).await
    }

    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError> {
        metadata::get_table_ddl(&self.database(schema), table).await
    }

    async fn get_diagram(&self, schema: &str, table: &str) -> Result<Diagram, AppError> {
        metadata::get_diagram(&self.database(schema), table).await
    }

    async fn apply_changes(
        &self,
        schema: &str,
        table: &str,
        changes: &[RowChange],
        inserts: &[RowInsert],
    ) -> Result<u64, AppError> {
        mutations::ensure_writable(self.is_read_only)?;
        mutations::apply_changes(&self.database(schema), table, changes, inserts).await
    }

    async fn delete_rows(
        &self,
        schema: &str,
        table: &str,
        rows: &[RowKey],
    ) -> Result<u64, AppError> {
        mutations::ensure_writable(self.is_read_only)?;
        mutations::delete_rows(&self.database(schema), table, rows).await
    }

    async fn close(&self) {
        self.client.clone().shutdown().await;
    }
}
