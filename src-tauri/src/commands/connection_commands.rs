use tauri::State;

use crate::error::AppError;
use crate::models::{ConnectedSession, ConnectionParams, ConnectionSecrets, SavedConnection};
use crate::services::connection_service;
use crate::state::AppState;

#[tauri::command]
pub fn list_connections(state: State<'_, AppState>) -> Result<Vec<SavedConnection>, AppError> {
    connection_service::list_connections(&state)
}

#[tauri::command]
pub fn save_connection(
    state: State<'_, AppState>,
    connection: SavedConnection,
    password: Option<String>,
    ssh_secret: Option<String>,
) -> Result<(), AppError> {
    connection_service::save_connection(&state, connection, password, ssh_secret)
}

#[tauri::command]
pub fn get_connection_secrets(id: String) -> ConnectionSecrets {
    connection_service::get_connection_secrets(&id)
}

#[tauri::command]
pub fn delete_connection(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    connection_service::delete_connection(&state, &id)
}

#[tauri::command]
pub async fn test_connection(
    state: State<'_, AppState>,
    params: ConnectionParams,
    saved_connection_id: Option<String>,
) -> Result<String, AppError> {
    connection_service::test_connection(&state, params, saved_connection_id).await
}

#[tauri::command]
pub async fn open_connection(
    state: State<'_, AppState>,
    params: ConnectionParams,
    saved_connection_id: Option<String>,
) -> Result<String, AppError> {
    connection_service::open_connection(&state, params, saved_connection_id).await
}

#[tauri::command]
pub async fn open_saved_connection(
    state: State<'_, AppState>,
    id: String,
) -> Result<ConnectedSession, AppError> {
    connection_service::open_saved_connection(&state, &id).await
}

#[tauri::command]
pub async fn close_connection(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<(), AppError> {
    connection_service::close_connection(&state, &session_id).await;
    Ok(())
}

#[tauri::command]
pub async fn select_database(
    state: State<'_, AppState>,
    session_id: String,
    database: String,
) -> Result<(), AppError> {
    connection_service::select_database(&state, &session_id, &database).await
}
