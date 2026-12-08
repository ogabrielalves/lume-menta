use sqlx::mysql::{MySqlConnectOptions, MySqlPoolOptions, MySqlSslMode};
use sqlx::{Executor, MySqlPool};

use crate::drivers::relational::connection::{
    ensure_reachable, pool_error, ACQUIRE_TIMEOUT, MAX_CONNECTIONS,
};
use crate::error::AppError;
use crate::models::ConnectionParams;

pub async fn open_pool(params: &ConnectionParams) -> Result<MySqlPool, AppError> {
    ensure_reachable(&connect_options(params), params).await?;

    let mut pool_options = MySqlPoolOptions::new()
        .max_connections(MAX_CONNECTIONS)
        .acquire_timeout(ACQUIRE_TIMEOUT);

    if params.is_read_only {
        pool_options = pool_options.after_connect(|connection, _| {
            Box::pin(async move {
                connection
                    .execute("SET SESSION TRANSACTION READ ONLY")
                    .await?;
                Ok(())
            })
        });
    }

    pool_options
        .connect_with(connect_options(params))
        .await
        .map_err(pool_error)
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
