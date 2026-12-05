use tauri::State;

use crate::error::AppError;
use crate::models::QueryResult;
use crate::services::query_service;
use crate::state::AppState;

#[tauri::command]
pub async fn execute_query(
    state: State<'_, AppState>,
    session_id: String,
    query_id: String,
    sql: String,
) -> Result<QueryResult, AppError> {
    query_service::execute(&state, &session_id, &query_id, &sql).await
}

#[tauri::command]
pub async fn cancel_query(state: State<'_, AppState>, query_id: String) -> Result<(), AppError> {
    query_service::cancel(&state, &query_id).await;
    Ok(())
}
