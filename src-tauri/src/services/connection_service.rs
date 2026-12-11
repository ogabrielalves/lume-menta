use std::sync::Arc;

use chrono::Utc;

use super::connection_store;
use crate::drivers::{self, DatabaseDriver};
use crate::error::AppError;
use crate::models::{
    ConnectedSession, ConnectionParams, ConnectionSecrets, SavedConnection, SshAuthMethod,
};
use crate::state::AppState;
use crate::tunnel::SshTunnel;

const KNOWN_HOSTS_FILE: &str = "ssh_known_hosts";
const TUNNEL_HOST: &str = "127.0.0.1";

fn with_stored_secrets(
    mut params: ConnectionParams,
    saved_connection_id: Option<&str>,
) -> ConnectionParams {
    let Some(id) = saved_connection_id else {
        return params;
    };

    if params.password.is_empty() {
        if let Some(password) = connection_store::stored_password(id) {
            params.password = password;
        }
    }

    let should_load_ssh_secret = params.ssh.is_enabled && params.ssh_secret.is_empty();

    if should_load_ssh_secret {
        if let Some(secret) = connection_store::stored_ssh_secret(id) {
            params.ssh_secret = secret;
        }
    }

    params
}

async fn establish(
    state: &AppState,
    params: ConnectionParams,
) -> Result<(Arc<dyn DatabaseDriver>, Option<SshTunnel>), AppError> {
    drivers::ensure_supported(&params.engine)?;

    let should_tunnel = params.ssh.is_enabled && !drivers::is_file_based(&params.engine);

    if !should_tunnel {
        let driver = drivers::connect(&params).await?;

        return Ok((driver, None));
    }

    let tunnel = SshTunnel::open(
        &params.ssh,
        &params.ssh_secret,
        &params.host,
        params.port,
        state.data_dir().join(KNOWN_HOSTS_FILE),
    )
    .await?;

    let mut through_tunnel = params;
    through_tunnel.host = TUNNEL_HOST.to_string();
    through_tunnel.port = tunnel.local_port();

    let driver = drivers::connect(&through_tunnel).await?;

    Ok((driver, Some(tunnel)))
}

fn touch_last_used(state: &AppState, id: &str, size_bytes: Option<u64>) -> Option<SavedConnection> {
    let data_dir = state.data_dir();
    let mut connections = connection_store::load_connections(data_dir).ok()?;

    connection_store::mark_connection_used(&mut connections, id, Utc::now().timestamp());

    if let Some(size) = size_bytes {
        connection_store::record_database_size(&mut connections, id, size);
    }

    if let Err(error) = connection_store::persist_connections(data_dir, &connections) {
        tracing::warn!(error = %error, "failed to persist last used time");
    }

    connections
        .into_iter()
        .find(|connection| connection.id == id)
}

pub fn list_connections(state: &AppState) -> Result<Vec<SavedConnection>, AppError> {
    connection_store::load_connections(state.data_dir())
}

pub fn save_connection(
    state: &AppState,
    connection: SavedConnection,
    password: Option<String>,
    ssh_secret: Option<String>,
) -> Result<(), AppError> {
    let data_dir = state.data_dir();
    let mut connections = connection_store::load_connections(data_dir)?;
    let id = connection.id.clone();
    let should_forget_secrets = !connection.should_save_password;
    let is_ssh_disabled = !connection.ssh.is_enabled;

    connection_store::upsert_connection(&mut connections, connection);
    connection_store::persist_connections(data_dir, &connections)?;

    if should_forget_secrets {
        connection_store::delete_password(&id);
        return Ok(());
    }

    if is_ssh_disabled {
        connection_store::delete_ssh_secret(&id);
    }

    if let Some(value) = password.filter(|value| !value.is_empty()) {
        connection_store::store_password(&id, &value)?;
    }

    let new_ssh_secret = ssh_secret.filter(|value| !value.is_empty());
    let should_store_ssh_secret = !is_ssh_disabled && new_ssh_secret.is_some();

    match new_ssh_secret {
        Some(value) if should_store_ssh_secret => connection_store::store_ssh_secret(&id, &value),
        _ => Ok(()),
    }
}

pub fn get_connection_secrets(id: &str) -> ConnectionSecrets {
    ConnectionSecrets {
        password: connection_store::stored_password(id).unwrap_or_default(),
        ssh_secret: connection_store::stored_ssh_secret(id).unwrap_or_default(),
    }
}

pub fn delete_connection(state: &AppState, id: &str) -> Result<(), AppError> {
    let data_dir = state.data_dir();
    let mut connections = connection_store::load_connections(data_dir)?;

    connection_store::remove_connection(&mut connections, id);
    connection_store::persist_connections(data_dir, &connections)?;
    connection_store::delete_password(id);

    Ok(())
}

pub async fn test_connection(
    state: &AppState,
    params: ConnectionParams,
    saved_connection_id: Option<String>,
) -> Result<String, AppError> {
    let params = with_stored_secrets(params, saved_connection_id.as_deref());
    let (driver, _tunnel) = establish(state, params).await?;
    let version = driver.server_version().await;

    driver.close().await;

    version
}

pub async fn open_connection(
    state: &AppState,
    params: ConnectionParams,
    saved_connection_id: Option<String>,
) -> Result<String, AppError> {
    let params = with_stored_secrets(params, saved_connection_id.as_deref());
    let (driver, tunnel) = establish(state, params).await?;
    let size_bytes = driver.database_size().await.ok();
    let session_id = state.add_session(driver, tunnel).await;

    if let Some(id) = saved_connection_id {
        touch_last_used(state, &id, size_bytes);
    }

    Ok(session_id)
}

pub async fn open_saved_connection(
    state: &AppState,
    id: &str,
) -> Result<ConnectedSession, AppError> {
    let connections = connection_store::load_connections(state.data_dir())?;
    let connection = connections
        .into_iter()
        .find(|item| item.id == id)
        .ok_or(AppError::ConnectionNotFound)?;

    let stored = if connection.should_save_password {
        connection_store::stored_password(id)
    } else {
        None
    };
    let is_anonymous = connection.user.is_empty();
    let password = match stored {
        Some(password) => password,
        None if is_anonymous => String::new(),
        None => return Err(AppError::PasswordRequired),
    };
    let ssh_secret = connection_store::stored_ssh_secret(id).unwrap_or_default();
    let needs_ssh_password = connection.ssh.is_enabled
        && connection.ssh.auth_method == SshAuthMethod::Password
        && ssh_secret.is_empty();

    if needs_ssh_password {
        return Err(AppError::PasswordRequired);
    }

    let params = ConnectionParams {
        engine: connection.engine.clone(),
        ssh: connection.ssh.clone(),
        ssh_secret,
        host: connection.host.clone(),
        port: connection.port,
        user: connection.user.clone(),
        password,
        database: connection.database.clone(),
        is_ssl_enabled: connection.is_ssl_enabled,
        should_reject_unauthorized: connection.should_reject_unauthorized,
        is_read_only: connection.is_read_only,
        cassandra: connection.cassandra.clone(),
    };

    let (driver, tunnel) = establish(state, params).await?;
    let size_bytes = driver.database_size().await.ok();
    let session_id = state.add_session(driver, tunnel).await;
    let updated = touch_last_used(state, id, size_bytes).unwrap_or(connection);

    Ok(ConnectedSession {
        session_id,
        connection: updated,
    })
}

pub async fn select_database(
    state: &AppState,
    session_id: &str,
    database: &str,
) -> Result<(), AppError> {
    state
        .driver(session_id)
        .await?
        .select_database(database)
        .await
}

pub async fn close_connection(state: &AppState, session_id: &str) {
    let driver = state.remove_session(session_id).await;

    if let Some(driver) = driver {
        driver.close().await;
    }
}
