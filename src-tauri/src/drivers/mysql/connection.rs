use std::sync::Arc;

use sqlx::mysql::{MySqlConnectOptions, MySqlDatabaseError, MySqlPoolOptions, MySqlSslMode};
use sqlx::{ConnectOptions, Connection, Executor, MySqlConnection, MySqlPool};
use tokio::sync::RwLock;

use super::QUOTE;

use crate::drivers::relational::connection::{
    ensure_reachable, pool_error, ACQUIRE_TIMEOUT, MAX_CONNECTIONS,
};
use crate::error::AppError;
use crate::models::ConnectionParams;

pub type SelectedDatabase = Arc<RwLock<String>>;

const READ_ONLY_SQL: &str = "SET SESSION TRANSACTION READ ONLY";
const UNKNOWN_VARIABLE_ERROR: u16 = 1193;
const TLS_FAILURES: [&str; 2] = ["fatal alert", "peer is incompatible"];

pub async fn open_pool(
    params: &ConnectionParams,
    selected_database: &SelectedDatabase,
) -> Result<MySqlPool, AppError> {
    let options = reachable_options(params).await?;

    let is_read_only = params.is_read_only;

    if is_read_only {
        ensure_read_only_support(&options).await?;
    }

    let on_connect = Arc::clone(selected_database);
    let on_acquire = Arc::clone(selected_database);

    MySqlPoolOptions::new()
        .max_connections(MAX_CONNECTIONS)
        .acquire_timeout(ACQUIRE_TIMEOUT)
        .after_connect(move |connection, _| {
            let selected_database = Arc::clone(&on_connect);

            Box::pin(async move {
                if is_read_only {
                    connection.execute(READ_ONLY_SQL).await?;
                }

                apply_database(connection, &selected_database).await
            })
        })
        .before_acquire(move |connection, _| {
            let selected_database = Arc::clone(&on_acquire);

            Box::pin(async move {
                apply_database(connection, &selected_database).await?;
                Ok(true)
            })
        })
        .connect_with(options)
        .await
        .map_err(pool_error)
}

pub async fn switch_database(
    connection: &mut MySqlConnection,
    database: &str,
) -> Result<(), sqlx::Error> {
    let sql = format!("USE {}", QUOTE.identifier(database));
    connection.execute(sql.as_str()).await?;

    Ok(())
}

async fn apply_database(
    connection: &mut MySqlConnection,
    selected_database: &SelectedDatabase,
) -> Result<(), sqlx::Error> {
    let database = selected_database.read().await.clone();
    let has_no_selection = database.is_empty();

    if has_no_selection {
        return Ok(());
    }

    switch_database(connection, &database).await
}

async fn reachable_options(params: &ConnectionParams) -> Result<MySqlConnectOptions, AppError> {
    let options = connect_options(params);
    let Err(error) = ensure_reachable(&options, params).await else {
        return Ok(options);
    };

    let is_ssl_optional = !params.is_ssl_enabled;
    let can_skip_ssl = is_ssl_optional && is_tls_failure(&error.to_string());

    let should_give_up = !can_skip_ssl;

    if should_give_up {
        return Err(error);
    }

    tracing::warn!("tls handshake failed, connecting without ssl");
    let plain_options = options.ssl_mode(MySqlSslMode::Disabled);
    ensure_reachable(&plain_options, params).await?;

    Ok(plain_options)
}

fn is_tls_failure(message: &str) -> bool {
    TLS_FAILURES.iter().any(|failure| message.contains(failure))
}

async fn ensure_read_only_support(options: &MySqlConnectOptions) -> Result<(), AppError> {
    let mut connection = options.connect().await.map_err(pool_error)?;
    let outcome = connection.execute(READ_ONLY_SQL).await;

    if let Err(error) = connection.close().await {
        tracing::warn!(error = %error, "failed to close read only check connection");
    }

    outcome.map(|_| ()).map_err(read_only_error)
}

fn read_only_error(error: sqlx::Error) -> AppError {
    let is_unsupported = error
        .as_database_error()
        .and_then(|database_error| database_error.try_downcast_ref::<MySqlDatabaseError>())
        .is_some_and(|mysql_error| mysql_error.number() == UNKNOWN_VARIABLE_ERROR);

    if is_unsupported {
        return AppError::Connection(
            "o modo somente leitura exige MySQL 5.6.5 ou mais novo. Desative essa opção para conectar."
                .to_string(),
        );
    }

    pool_error(error)
}

fn ssl_mode(params: &ConnectionParams) -> MySqlSslMode {
    let is_ssl_disabled = !params.is_ssl_enabled;

    if is_ssl_disabled {
        return MySqlSslMode::Preferred;
    }

    if params.should_reject_unauthorized {
        MySqlSslMode::VerifyCa
    } else {
        MySqlSslMode::Required
    }
}

fn connect_options(params: &ConnectionParams) -> MySqlConnectOptions {
    let mut options = MySqlConnectOptions::new()
        .host(&params.host)
        .port(params.port)
        .username(&params.user)
        .password(&params.password)
        .ssl_mode(ssl_mode(params));

    let has_database = !params.database.is_empty();

    if has_database {
        options = options.database(&params.database);
    }

    options
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_only_tls_failures() {
        assert!(is_tls_failure("received fatal alert: HandshakeFailure"));
        assert!(is_tls_failure(
            "peer is incompatible: ServerDoesNotSupportTls12Or13"
        ));
        assert!(!is_tls_failure("Access denied for user 'root'"));
    }
}
