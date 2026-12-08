use std::time::Duration;

use sqlx::{ConnectOptions, Connection as _};

use crate::error::AppError;
use crate::models::ConnectionParams;

pub const MAX_CONNECTIONS: u32 = 5;
pub const ACQUIRE_TIMEOUT: Duration = Duration::from_secs(10);

pub async fn ensure_reachable<O>(options: &O, params: &ConnectionParams) -> Result<(), AppError>
where
    O: ConnectOptions,
    O::Connection: Sized,
{
    let probe = tokio::time::timeout(ACQUIRE_TIMEOUT, options.connect()).await;

    let connection = match probe {
        Ok(Ok(connection)) => connection,
        Ok(Err(error)) => {
            tracing::error!(engine = %params.engine, error = %error, "failed to open connection");
            return Err(AppError::Connection(error.to_string()));
        }
        Err(_) => {
            tracing::error!(engine = %params.engine, "connection timed out");
            return Err(AppError::Connection(format!(
                "tempo esgotado ao tentar alcançar {}:{}. Verifique host, porta e firewall.",
                params.host, params.port
            )));
        }
    };

    if let Err(error) = connection.close().await {
        tracing::warn!(error = %error, "failed to close probe connection");
    }

    Ok(())
}

pub fn pool_error(error: sqlx::Error) -> AppError {
    AppError::Connection(error.to_string())
}
