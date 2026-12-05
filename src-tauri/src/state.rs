use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Arc,
};

use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::drivers::DatabaseDriver;
use crate::error::AppError;
use crate::tunnel::SshTunnel;

pub struct AppState {
    data_dir: PathBuf,
    sessions: Mutex<HashMap<String, Arc<dyn DatabaseDriver>>>,
    tunnels: Mutex<HashMap<String, SshTunnel>>,
    running_queries: Mutex<HashMap<String, CancellationToken>>,
}

impl AppState {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            sessions: Mutex::new(HashMap::new()),
            tunnels: Mutex::new(HashMap::new()),
            running_queries: Mutex::new(HashMap::new()),
        }
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub async fn add_session(
        &self,
        driver: Arc<dyn DatabaseDriver>,
        tunnel: Option<SshTunnel>,
    ) -> String {
        let session_id = Uuid::new_v4().to_string();
        self.sessions
            .lock()
            .await
            .insert(session_id.clone(), driver);

        if let Some(tunnel) = tunnel {
            self.tunnels.lock().await.insert(session_id.clone(), tunnel);
        }

        session_id
    }

    pub async fn driver(&self, session_id: &str) -> Result<Arc<dyn DatabaseDriver>, AppError> {
        let sessions = self.sessions.lock().await;

        sessions
            .get(session_id)
            .cloned()
            .ok_or(AppError::SessionNotFound)
    }

    pub async fn remove_session(&self, session_id: &str) -> Option<Arc<dyn DatabaseDriver>> {
        let driver = self.sessions.lock().await.remove(session_id);
        self.tunnels.lock().await.remove(session_id);

        driver
    }

    pub async fn start_query(&self, query_id: &str) -> CancellationToken {
        let token = CancellationToken::new();
        self.running_queries
            .lock()
            .await
            .insert(query_id.to_string(), token.clone());
        token
    }

    pub async fn finish_query(&self, query_id: &str) {
        self.running_queries.lock().await.remove(query_id);
    }

    pub async fn cancel_query(&self, query_id: &str) -> bool {
        let token = self.running_queries.lock().await.remove(query_id);

        match token {
            Some(token) => {
                token.cancel();
                true
            }
            None => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state() -> AppState {
        AppState::new(PathBuf::from("."))
    }

    #[tokio::test]
    async fn fails_for_unknown_session() {
        let result = state().driver("missing").await;

        assert!(matches!(result, Err(AppError::SessionNotFound)));
    }

    #[tokio::test]
    async fn cancels_running_query() {
        let state = state();
        let token = state.start_query("q1").await;

        let was_cancelled = state.cancel_query("q1").await;

        assert!(was_cancelled);
        assert!(token.is_cancelled());
    }

    #[tokio::test]
    async fn ignores_cancel_of_finished_query() {
        let state = state();
        state.start_query("q1").await;
        state.finish_query("q1").await;

        assert!(!state.cancel_query("q1").await);
    }
}
