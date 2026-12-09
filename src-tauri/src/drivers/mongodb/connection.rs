use std::time::Duration;

use mongodb::bson::doc;
use mongodb::options::{ClientOptions, Credential, ServerAddress, Tls, TlsOptions};
use mongodb::Client;

use crate::error::AppError;
use crate::models::ConnectionParams;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const AUTH_DATABASE: &str = "admin";

pub async fn open_client(params: &ConnectionParams) -> Result<Client, AppError> {
    let database = params.database.trim();
    let has_database = !database.is_empty();

    if !has_database {
        return Err(AppError::Connection(
            "informe o nome do banco de dados do MongoDB.".to_string(),
        ));
    }

    let client = Client::with_options(build_options(params)).map_err(connection_error)?;

    client
        .database(database)
        .run_command(doc! { "ping": 1 })
        .await
        .map_err(connection_error)?;

    Ok(client)
}

fn build_options(params: &ConnectionParams) -> ClientOptions {
    let mut options = ClientOptions::default();
    options.hosts = vec![ServerAddress::Tcp {
        host: params.host.clone(),
        port: Some(params.port),
    }];
    options.connect_timeout = Some(CONNECT_TIMEOUT);
    options.server_selection_timeout = Some(CONNECT_TIMEOUT);
    options.app_name = Some("Lume Menta".to_string());

    if params.ssh.is_enabled {
        options.direct_connection = Some(true);
    }

    let has_user = !params.user.is_empty();

    if has_user {
        let mut credential = Credential::default();
        credential.username = Some(params.user.clone());
        credential.password = Some(params.password.clone());
        credential.source = Some(AUTH_DATABASE.to_string());
        options.credential = Some(credential);
    }

    if params.is_ssl_enabled {
        let mut tls = TlsOptions::default();
        tls.allow_invalid_certificates = Some(!params.should_reject_unauthorized);
        options.tls = Some(Tls::Enabled(tls));
    }

    options
}

fn connection_error(error: mongodb::error::Error) -> AppError {
    tracing::error!(error = %error, "failed to open mongodb connection");

    AppError::Connection(error.to_string())
}
