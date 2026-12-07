use std::{fs, path::Path};

use serde::Deserialize;

use crate::error::AppError;
use crate::models::{SavedConnection, SshSettings};

const CONNECTIONS_FILE: &str = "connections.json";
const KEYRING_SERVICE: &str = "lume-menta";

#[derive(Deserialize)]
struct LegacyConnection {
    id: String,
    name: String,
    color: String,
    engine: String,
    host: String,
    port: u16,
    user: String,
    database: String,
    ssl: bool,
    reject_unauthorized: bool,
    read_only: bool,
    save_password: bool,
    last_used: Option<i64>,
}

impl From<LegacyConnection> for SavedConnection {
    fn from(legacy: LegacyConnection) -> Self {
        SavedConnection {
            id: legacy.id,
            name: legacy.name,
            color: legacy.color,
            engine: legacy.engine,
            host: legacy.host,
            port: legacy.port,
            user: legacy.user,
            database: legacy.database,
            is_ssl_enabled: legacy.ssl,
            should_reject_unauthorized: legacy.reject_unauthorized,
            is_read_only: legacy.read_only,
            should_save_password: legacy.save_password,
            ssh: SshSettings::default(),
            cassandra: Default::default(),
            tags: Vec::new(),
            last_used_at: legacy.last_used,
            last_size_bytes: None,
        }
    }
}

fn parse_connections(content: &str) -> Result<Vec<SavedConnection>, AppError> {
    let current = serde_json::from_str::<Vec<SavedConnection>>(content);

    if let Ok(connections) = current {
        return Ok(connections);
    }

    let legacy =
        serde_json::from_str::<Vec<LegacyConnection>>(content).map_err(AppError::storage)?;

    Ok(legacy.into_iter().map(SavedConnection::from).collect())
}

pub fn load_connections(data_dir: &Path) -> Result<Vec<SavedConnection>, AppError> {
    let path = data_dir.join(CONNECTIONS_FILE);
    let is_missing = !path.exists();

    if is_missing {
        return Ok(Vec::new());
    }

    let content = fs::read_to_string(&path).map_err(AppError::storage)?;

    parse_connections(&content)
}

pub fn persist_connections(
    data_dir: &Path,
    connections: &[SavedConnection],
) -> Result<(), AppError> {
    fs::create_dir_all(data_dir).map_err(AppError::storage)?;
    let content = serde_json::to_string_pretty(connections).map_err(AppError::storage)?;

    fs::write(data_dir.join(CONNECTIONS_FILE), content).map_err(AppError::storage)
}

pub fn upsert_connection(connections: &mut Vec<SavedConnection>, connection: SavedConnection) {
    let existing = connections.iter_mut().find(|item| item.id == connection.id);

    match existing {
        Some(slot) => {
            let last_used_at = slot.last_used_at;
            let last_size_bytes = slot.last_size_bytes;
            *slot = connection;
            slot.last_used_at = last_used_at;
            slot.last_size_bytes = last_size_bytes;
        }
        None => connections.push(connection),
    }
}

pub fn mark_connection_used(connections: &mut [SavedConnection], id: &str, timestamp: i64) {
    let existing = connections.iter_mut().find(|item| item.id == id);

    if let Some(connection) = existing {
        connection.last_used_at = Some(timestamp);
    }
}

pub fn record_database_size(connections: &mut [SavedConnection], id: &str, size_bytes: u64) {
    let existing = connections.iter_mut().find(|item| item.id == id);

    if let Some(connection) = existing {
        connection.last_size_bytes = Some(size_bytes);
    }
}

pub fn remove_connection(connections: &mut Vec<SavedConnection>, id: &str) {
    connections.retain(|item| item.id != id);
}

fn ssh_secret_key(id: &str) -> String {
    format!("{id}:ssh")
}

fn read_secret(key: &str) -> Option<String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, key).ok()?;

    entry.get_password().ok()
}

fn write_secret(key: &str, value: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, key).map_err(AppError::storage)?;

    entry.set_password(value).map_err(AppError::storage)
}

fn remove_secret(key: &str) {
    let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, key) else {
        return;
    };

    if let Err(error) = entry.delete_credential() {
        tracing::warn!(error = %error, "failed to delete stored credential");
    }
}

pub fn stored_password(id: &str) -> Option<String> {
    read_secret(id)
}

pub fn store_password(id: &str, password: &str) -> Result<(), AppError> {
    write_secret(id, password)
}

pub fn stored_ssh_secret(id: &str) -> Option<String> {
    read_secret(&ssh_secret_key(id))
}

pub fn store_ssh_secret(id: &str, secret: &str) -> Result<(), AppError> {
    write_secret(&ssh_secret_key(id), secret)
}

pub fn delete_password(id: &str) {
    remove_secret(id);
    remove_secret(&ssh_secret_key(id));
}

pub fn delete_ssh_secret(id: &str) {
    remove_secret(&ssh_secret_key(id));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn connection(id: &str, name: &str) -> SavedConnection {
        SavedConnection {
            id: id.to_string(),
            name: name.to_string(),
            color: "#2EE6A6".to_string(),
            engine: "postgresql".to_string(),
            host: "localhost".to_string(),
            port: 5432,
            user: "postgres".to_string(),
            database: "app".to_string(),
            is_ssl_enabled: false,
            should_reject_unauthorized: true,
            is_read_only: false,
            should_save_password: true,
            ssh: SshSettings::default(),
            cassandra: Default::default(),
            tags: Vec::new(),
            last_used_at: None,
            last_size_bytes: None,
        }
    }

    #[test]
    fn appends_new_connection() {
        let mut list = vec![connection("a", "A")];

        upsert_connection(&mut list, connection("b", "B"));

        assert_eq!(list.len(), 2);
    }

    #[test]
    fn replaces_existing_but_keeps_last_used() {
        let mut list = vec![connection("a", "A")];
        mark_connection_used(&mut list, "a", 100);

        upsert_connection(&mut list, connection("a", "Renamed"));

        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Renamed");
        assert_eq!(list[0].last_used_at, Some(100));
    }

    #[test]
    fn records_size_and_keeps_it_when_saving_again() {
        let mut list = vec![connection("a", "A")];

        record_database_size(&mut list, "a", 1024);
        upsert_connection(&mut list, connection("a", "Renamed"));

        assert_eq!(list[0].last_size_bytes, Some(1024));
    }

    #[test]
    fn marks_only_matching_connection() {
        let mut list = vec![connection("a", "A"), connection("b", "B")];

        mark_connection_used(&mut list, "b", 50);

        assert_eq!(list[0].last_used_at, None);
        assert_eq!(list[1].last_used_at, Some(50));
    }

    #[test]
    fn removes_connection_by_id() {
        let mut list = vec![connection("a", "A"), connection("b", "B")];

        remove_connection(&mut list, "a");

        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "b");
    }

    #[test]
    fn reads_legacy_snake_case_file() {
        let legacy = r##"[{"id":"a","name":"A","color":"#fff","engine":"postgresql","host":"h","port":5432,"user":"u","database":"d","ssl":true,"reject_unauthorized":false,"read_only":true,"save_password":true,"last_used":10}]"##;

        let parsed = parse_connections(legacy).unwrap();

        assert!(parsed[0].is_ssl_enabled);
        assert!(parsed[0].is_read_only);
        assert_eq!(parsed[0].last_used_at, Some(10));
    }

    #[test]
    fn persists_and_loads_round_trip() {
        let dir = std::env::temp_dir().join(format!("lume-menta-test-{}", uuid::Uuid::new_v4()));
        let list = vec![connection("a", "A")];

        persist_connections(&dir, &list).unwrap();
        let loaded = load_connections(&dir).unwrap();
        fs::remove_dir_all(&dir).unwrap();

        assert_eq!(loaded, list);
    }

    #[test]
    fn loads_empty_when_file_is_missing() {
        let dir = std::env::temp_dir().join(format!("lume-menta-test-{}", uuid::Uuid::new_v4()));

        assert!(load_connections(&dir).unwrap().is_empty());
    }
}
