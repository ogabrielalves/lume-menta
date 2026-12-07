use tauri::State;

use crate::error::AppError;
use crate::models::{
    Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject, TableFilter, TableSort,
    TableStructure,
};
use crate::services::schema_service;
use crate::state::AppState;

#[tauri::command]
pub async fn list_objects(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
) -> Result<Vec<SchemaObject>, AppError> {
    schema_service::list_objects(&state, &session_id, &schema).await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn fetch_table_rows(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
    filter: Option<TableFilter>,
    sort: Option<TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    schema_service::fetch_table_rows(
        &state,
        &session_id,
        &schema,
        &table,
        filter,
        sort,
        limit,
        offset,
    )
    .await
}

#[tauri::command]
pub async fn describe_table(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
) -> Result<TableStructure, AppError> {
    schema_service::describe_table(&state, &session_id, &schema, &table).await
}

#[tauri::command]
pub async fn get_table_ddl(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
) -> Result<String, AppError> {
    schema_service::get_table_ddl(&state, &session_id, &schema, &table).await
}

#[tauri::command]
pub async fn get_diagram(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
) -> Result<Diagram, AppError> {
    schema_service::get_diagram(&state, &session_id, &schema, &table).await
}

#[tauri::command]
pub async fn apply_table_changes(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
    changes: Vec<RowChange>,
    inserts: Vec<RowInsert>,
) -> Result<u64, AppError> {
    schema_service::apply_table_changes(&state, &session_id, &schema, &table, changes, inserts)
        .await
}

#[tauri::command]
pub async fn delete_table_rows(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
    rows: Vec<RowKey>,
) -> Result<u64, AppError> {
    schema_service::delete_table_rows(&state, &session_id, &schema, &table, rows).await
}

#[tauri::command]
pub async fn count_table_rows(
    state: State<'_, AppState>,
    session_id: String,
    schema: String,
    table: String,
    filter: Option<TableFilter>,
) -> Result<u64, AppError> {
    schema_service::count_table_rows(&state, &session_id, &schema, &table, filter).await
}
