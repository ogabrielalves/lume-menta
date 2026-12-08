use sqlx::postgres::{PgConnectOptions, PgPoolOptions, PgSslMode};
use sqlx::PgPool;

use crate::drivers::relational::connection::{
    ensure_reachable, pool_error, ACQUIRE_TIMEOUT, MAX_CONNECTIONS,
};
use crate::error::AppError;
use crate::models::ConnectionParams;

pub async fn open_pool(params: &ConnectionParams) -> Result<PgPool, AppError> {
    ensure_reachable(&connect_options(params), params).await?;

    PgPoolOptions::new()
        .max_connections(MAX_CONNECTIONS)
        .acquire_timeout(ACQUIRE_TIMEOUT)
        .connect_with(connect_options(params))
        .await
        .map_err(pool_error)
}

fn ssl_mode(params: &ConnectionParams) -> PgSslMode {
    let is_ssl_disabled = !params.is_ssl_enabled;

    if is_ssl_disabled {
        return PgSslMode::Prefer;
    }

    if params.should_reject_unauthorized {
        PgSslMode::VerifyCa
    } else {
        PgSslMode::Require
    }
}

fn connect_options(params: &ConnectionParams) -> PgConnectOptions {
    let mut options = PgConnectOptions::new()
        .host(&params.host)
        .port(params.port)
        .username(&params.user)
        .password(&params.password)
        .ssl_mode(ssl_mode(params));

    let has_database = !params.database.is_empty();

    if has_database {
        options = options.database(&params.database);
    }

    if params.is_read_only {
        options = options.options([("default_transaction_read_only", "on")]);
    }

    options
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::SshSettings;

    fn params(is_ssl_enabled: bool, should_reject_unauthorized: bool) -> ConnectionParams {
        ConnectionParams {
            engine: "postgresql".to_string(),
            ssh: SshSettings::default(),
            cassandra: Default::default(),
            ssh_secret: String::new(),
            host: "localhost".to_string(),
            port: 5432,
            user: "postgres".to_string(),
            password: String::new(),
            database: String::new(),
            is_ssl_enabled,
            should_reject_unauthorized,
            is_read_only: false,
        }
    }

    #[test]
    fn picks_ssl_mode_from_params() {
        assert!(matches!(ssl_mode(&params(false, true)), PgSslMode::Prefer));
        assert!(matches!(ssl_mode(&params(true, true)), PgSslMode::VerifyCa));
        assert!(matches!(ssl_mode(&params(true, false)), PgSslMode::Require));
    }
}
