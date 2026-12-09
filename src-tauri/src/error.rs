use serde::{Serialize, Serializer};
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Falha ao conectar: {0}")]
    Connection(String),
    #[error("Erro na query: {0}")]
    Query(String),
    #[error("Sessão encerrada. Conecte-se novamente.")]
    SessionNotFound,
    #[error("Conexão não encontrada.")]
    ConnectionNotFound,
    #[error("Senha necessária para conectar.")]
    PasswordRequired,
    #[error("Query cancelada.")]
    Cancelled,
    #[error("{0}")]
    InvalidInput(String),
    #[error("Falha ao acessar o armazenamento local: {0}")]
    Storage(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum ErrorKind {
    Connection,
    Query,
    SessionNotFound,
    ConnectionNotFound,
    PasswordRequired,
    Cancelled,
    InvalidInput,
    Storage,
}

#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct ErrorPayload {
    pub kind: ErrorKind,
    pub message: String,
}

impl AppError {
    pub fn kind(&self) -> ErrorKind {
        match self {
            AppError::Connection(_) => ErrorKind::Connection,
            AppError::Query(_) => ErrorKind::Query,
            AppError::SessionNotFound => ErrorKind::SessionNotFound,
            AppError::ConnectionNotFound => ErrorKind::ConnectionNotFound,
            AppError::PasswordRequired => ErrorKind::PasswordRequired,
            AppError::Cancelled => ErrorKind::Cancelled,
            AppError::InvalidInput(_) => ErrorKind::InvalidInput,
            AppError::Storage(_) => ErrorKind::Storage,
        }
    }

    pub fn storage(error: impl std::fmt::Display) -> Self {
        AppError::Storage(error.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let payload = ErrorPayload {
            kind: self.kind(),
            message: self.to_string(),
        };
        payload.serialize(serializer)
    }
}

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        let message = match &error {
            sqlx::Error::Database(database_error) => database_error.message().to_string(),
            other => other.to_string(),
        };
        AppError::Query(message)
    }
}

impl From<mongodb::error::Error> for AppError {
    fn from(error: mongodb::error::Error) -> Self {
        AppError::Query(error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_as_kind_and_message() {
        let value = serde_json::to_value(AppError::PasswordRequired).unwrap();

        assert_eq!(value["kind"], "passwordRequired");
        assert_eq!(value["message"], "Senha necessária para conectar.");
    }

    #[test]
    fn keeps_cancelled_kind() {
        assert_eq!(AppError::Cancelled.kind(), ErrorKind::Cancelled);
    }

    #[test]
    fn prefixes_query_errors() {
        let error = AppError::Query("relation missing".to_string());

        assert_eq!(error.to_string(), "Erro na query: relation missing");
    }
}
