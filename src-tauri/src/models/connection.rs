use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum SshAuthMethod {
    #[default]
    Password,
    PrivateKey,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export)]
pub struct SshSettings {
    pub is_enabled: bool,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub auth_method: SshAuthMethod,
    pub private_key_path: String,
}

impl Default for SshSettings {
    fn default() -> Self {
        Self {
            is_enabled: false,
            host: String::new(),
            port: 22,
            user: String::new(),
            auth_method: SshAuthMethod::Password,
            private_key_path: String::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum Consistency {
    One,
    LocalOne,
    Two,
    Three,
    Quorum,
    #[default]
    LocalQuorum,
    All,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", default)]
#[ts(export)]
pub struct CassandraSettings {
    pub consistency: Consistency,
    pub datacenter: String,
    pub ca_certificate_path: String,
    pub client_certificate_path: String,
    pub client_key_path: String,
}

#[derive(Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ConnectionParams {
    pub engine: String,
    #[serde(default)]
    pub ssh: SshSettings,
    #[serde(default)]
    pub ssh_secret: String,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub password: String,
    pub database: String,
    pub is_ssl_enabled: bool,
    pub should_reject_unauthorized: bool,
    pub is_read_only: bool,
    #[serde(default)]
    pub cassandra: CassandraSettings,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SavedConnection {
    pub id: String,
    pub name: String,
    pub color: String,
    pub engine: String,
    pub host: String,
    pub port: u16,
    pub user: String,
    pub database: String,
    pub is_ssl_enabled: bool,
    pub should_reject_unauthorized: bool,
    pub is_read_only: bool,
    pub should_save_password: bool,
    #[serde(default)]
    pub ssh: SshSettings,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub cassandra: CassandraSettings,
    #[ts(type = "number | null")]
    pub last_used_at: Option<i64>,
    #[serde(default)]
    #[ts(type = "number | null")]
    pub last_size_bytes: Option<u64>,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ConnectionSecrets {
    pub password: String,
    pub ssh_secret: String,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct ConnectedSession {
    pub session_id: String,
    pub connection: SavedConnection,
}
