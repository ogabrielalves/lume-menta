use crate::error::AppError;
use crate::models::QueryResult;
use crate::state::AppState;

pub const DEFAULT_ROW_LIMIT: usize = 1000;

pub async fn execute(
    state: &AppState,
    session_id: &str,
    query_id: &str,
    sql: &str,
) -> Result<QueryResult, AppError> {
    let has_sql = !sql.trim().is_empty();

    if !has_sql {
        return Err(AppError::InvalidInput(
            "Digite uma consulta SQL.".to_string(),
        ));
    }

    let driver = state.driver(session_id).await?;
    let token = state.start_query(query_id).await;

    let result = tokio::select! {
        result = driver.execute_query(sql, DEFAULT_ROW_LIMIT) => result,
        _ = token.cancelled() => Err(AppError::Cancelled),
    };

    state.finish_query(query_id).await;

    result
}

pub async fn cancel(state: &AppState, query_id: &str) {
    state.cancel_query(query_id).await;
}

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::Arc, time::Duration};

    use async_trait::async_trait;

    use super::*;
    use crate::drivers::DatabaseDriver;
    use crate::models::{
        Diagram, RowChange, RowInsert, RowKey, SchemaObject, TableFilter, TableSort, TableStructure,
    };

    struct SlowDriver;

    #[async_trait]
    impl DatabaseDriver for SlowDriver {
        async fn server_version(&self) -> Result<String, AppError> {
            Ok("test".to_string())
        }

        async fn database_size(&self) -> Result<u64, AppError> {
            Ok(0)
        }

        async fn execute_query(&self, _sql: &str, _limit: usize) -> Result<QueryResult, AppError> {
            tokio::time::sleep(Duration::from_secs(30)).await;
            Err(AppError::Query("never reached".to_string()))
        }

        async fn list_objects(&self, _schema: &str) -> Result<Vec<SchemaObject>, AppError> {
            Ok(Vec::new())
        }

        async fn fetch_table_rows(
            &self,
            _schema: &str,
            _table: &str,
            _filter: Option<&TableFilter>,
            _sort: Option<&TableSort>,
            _limit: u32,
            _offset: u32,
        ) -> Result<QueryResult, AppError> {
            Err(AppError::Cancelled)
        }

        async fn describe_table(
            &self,
            _schema: &str,
            _table: &str,
        ) -> Result<TableStructure, AppError> {
            Err(AppError::Cancelled)
        }

        async fn get_table_ddl(&self, _schema: &str, _table: &str) -> Result<String, AppError> {
            Err(AppError::Cancelled)
        }

        async fn get_diagram(&self, _schema: &str, _table: &str) -> Result<Diagram, AppError> {
            Err(AppError::Cancelled)
        }

        async fn apply_changes(
            &self,
            _schema: &str,
            _table: &str,
            _changes: &[RowChange],
            _inserts: &[RowInsert],
        ) -> Result<u64, AppError> {
            Err(AppError::Cancelled)
        }

        async fn delete_rows(
            &self,
            _schema: &str,
            _table: &str,
            _rows: &[RowKey],
        ) -> Result<u64, AppError> {
            Err(AppError::Cancelled)
        }

        async fn count_rows(
            &self,
            _schema: &str,
            _table: &str,
            _filter: Option<&TableFilter>,
        ) -> Result<u64, AppError> {
            Err(AppError::Cancelled)
        }

        async fn close(&self) {}
    }

    #[tokio::test]
    async fn rejects_blank_sql() {
        let state = AppState::new(PathBuf::from("."));

        let result = execute(&state, "any", "q1", "   ").await;

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[tokio::test]
    async fn fails_without_session() {
        let state = AppState::new(PathBuf::from("."));

        let result = execute(&state, "missing", "q1", "select 1").await;

        assert!(matches!(result, Err(AppError::SessionNotFound)));
    }

    #[tokio::test]
    async fn returns_cancelled_when_query_is_cancelled() {
        let state = Arc::new(AppState::new(PathBuf::from(".")));
        let session_id = state.add_session(Arc::new(SlowDriver), None).await;

        let running = {
            let state = Arc::clone(&state);
            tokio::spawn(
                async move { execute(&state, &session_id, "q1", "select pg_sleep(30)").await },
            )
        };

        let mut was_cancelled = false;

        while !was_cancelled {
            tokio::time::sleep(Duration::from_millis(20)).await;
            was_cancelled = state.cancel_query("q1").await;
        }

        let result = running.await.unwrap();

        assert!(matches!(result, Err(AppError::Cancelled)));
    }
}
