mod commands;
mod drivers;
mod error;
mod models;
mod services;
mod state;
mod tunnel;

use tauri::Manager;

use commands::{connection_commands, query_commands, schema_commands};
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .init();

    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            app.manage(AppState::new(data_dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            connection_commands::list_connections,
            connection_commands::save_connection,
            connection_commands::get_connection_secrets,
            connection_commands::delete_connection,
            connection_commands::test_connection,
            connection_commands::open_connection,
            connection_commands::open_saved_connection,
            connection_commands::close_connection,
            connection_commands::select_database,
            query_commands::execute_query,
            query_commands::cancel_query,
            schema_commands::list_objects,
            schema_commands::fetch_table_rows,
            schema_commands::describe_table,
            schema_commands::get_table_ddl,
            schema_commands::get_diagram,
            schema_commands::apply_table_changes,
            schema_commands::delete_table_rows,
            schema_commands::count_table_rows,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        tracing::error!(error = %error, "failed to run the application");
    }
}
