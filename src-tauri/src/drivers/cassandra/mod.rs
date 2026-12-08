mod connection;
mod errors;
#[cfg(test)]
mod integration_tests;
mod metadata;
mod mutations;
mod query;
mod results;
mod table_data;
mod tls;
mod values;

use async_trait::async_trait;
use scylla::client::session::Session;

use super::common::Quote;
use super::DatabaseDriver;
use crate::error::AppError;
use crate::models::{
    ConnectionParams, Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure,
};

const QUOTE: Quote = Quote('"');
const PAGE_ROWS: usize = 1000;

pub struct CassandraDriver {
    session: Session,
    is_read_only: bool,
}

impl CassandraDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let session = connection::open_session(params).await?;

        Ok(Self {
            session,
            is_read_only: params.is_read_only,
        })
    }

    fn ensure_writable(&self) -> Result<(), AppError> {
        if !self.is_read_only {
            return Ok(());
        }

        Err(AppError::InvalidInput(
            "Esta conexão é somente leitura.".to_string(),
        ))
    }
}

#[async_trait]
impl DatabaseDriver for CassandraDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        metadata::server_version(&self.session).await
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        Err(AppError::Query(
            "O Cassandra não informa o tamanho total do keyspace.".to_string(),
        ))
    }

    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
        let is_write = !query::is_read_only_statement(sql);

        if is_write {
            self.ensure_writable()?;
        }

        query::execute(&self.session, sql, limit).await
    }

    async fn list_objects(&self, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
        metadata::list_objects(&self.session, schema).await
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
        table_data::fetch_rows(&self.session, schema, table, filter, sort, limit, offset).await
    }

    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
    ) -> Result<u64, AppError> {
        table_data::count_rows(&self.session, schema, table, filter).await
    }

    async fn describe_table(&self, schema: &str, table: &str) -> Result<TableStructure, AppError> {
        metadata::describe_table(&self.session, schema, table).await
    }

    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError> {
        metadata::get_table_ddl(&self.session, schema, table).await
    }

    async fn get_diagram(&self, schema: &str, table: &str) -> Result<Diagram, AppError> {
        metadata::get_diagram(&self.session, schema, table).await
    }

    async fn apply_changes(
        &self,
        schema: &str,
        table: &str,
        changes: &[RowChange],
        inserts: &[RowInsert],
    ) -> Result<u64, AppError> {
        self.ensure_writable()?;
        mutations::apply_changes(&self.session, schema, table, changes, inserts).await
    }

    async fn delete_rows(
        &self,
        schema: &str,
        table: &str,
        rows: &[RowKey],
    ) -> Result<u64, AppError> {
        self.ensure_writable()?;
        mutations::delete_rows(&self.session, schema, table, rows).await
    }

    async fn close(&self) {}
}
