use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};

use russh::{
    client::{self, Handle},
    keys::{self, PrivateKeyWithHashAlg, PublicKeyOrCertificate},
};
use tokio::{net::TcpListener, task::JoinHandle, time::timeout};

use crate::error::AppError;
use crate::models::{SshAuthMethod, SshSettings};

const SSH_TIMEOUT: Duration = Duration::from_secs(15);
const LOCAL_ADDRESS: &str = "127.0.0.1";

struct TrustOnFirstUse {
    known_hosts: PathBuf,
    host: String,
    port: u16,
    was_key_changed: Arc<AtomicBool>,
}

impl client::Handler for TrustOnFirstUse {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let PublicKeyOrCertificate::PublicKey { key, .. } = server_public_key else {
            return Ok(false);
        };

        let check = keys::known_hosts::check_known_hosts_path(
            &self.host,
            self.port,
            key,
            &self.known_hosts,
        );

        match check {
            Ok(true) => Ok(true),
            Ok(false) => {
                let learned = keys::known_hosts::learn_known_hosts_path(
                    &self.host,
                    self.port,
                    key,
                    &self.known_hosts,
                );

                if let Err(error) = learned {
                    tracing::warn!(error = %error, "failed to remember the SSH host key");
                }

                Ok(true)
            }
            Err(keys::Error::KeyChanged { .. }) => {
                self.was_key_changed.store(true, Ordering::SeqCst);
                Ok(false)
            }
            Err(error) => Err(error.into()),
        }
    }
}

pub struct SshTunnel {
    local_port: u16,
    task: JoinHandle<()>,
}

impl SshTunnel {
    pub async fn open(
        settings: &SshSettings,
        secret: &str,
        remote_host: &str,
        remote_port: u16,
        known_hosts: PathBuf,
    ) -> Result<Self, AppError> {
        validate_settings(settings)?;

        let was_key_changed = Arc::new(AtomicBool::new(false));
        let handler = TrustOnFirstUse {
            known_hosts,
            host: settings.host.clone(),
            port: settings.port,
            was_key_changed: Arc::clone(&was_key_changed),
        };
        let address = (settings.host.clone(), settings.port);
        let connecting = client::connect(Arc::new(client::Config::default()), address, handler);

        let mut session = timeout(SSH_TIMEOUT, connecting)
            .await
            .map_err(|_| {
                AppError::Connection(format!(
                    "Tempo esgotado ao conectar no servidor SSH {}:{}.",
                    settings.host, settings.port
                ))
            })?
            .map_err(|error| describe_connect_error(&error, &was_key_changed, settings))?;

        authenticate(&mut session, settings, secret).await?;

        let listener = TcpListener::bind((LOCAL_ADDRESS, 0))
            .await
            .map_err(|error| AppError::Connection(error.to_string()))?;
        let local_port = listener
            .local_addr()
            .map_err(|error| AppError::Connection(error.to_string()))?
            .port();
        let remote_host = remote_host.to_string();
        let task = tokio::spawn(forward_connections(
            session,
            listener,
            remote_host,
            remote_port,
        ));

        Ok(Self { local_port, task })
    }

    pub fn local_port(&self) -> u16 {
        self.local_port
    }
}

impl Drop for SshTunnel {
    fn drop(&mut self) {
        self.task.abort();
    }
}

fn validate_settings(settings: &SshSettings) -> Result<(), AppError> {
    let has_host = !settings.host.trim().is_empty();
    let has_user = !settings.user.trim().is_empty();
    let needs_key_path = settings.auth_method == SshAuthMethod::PrivateKey;
    let has_key_path = !settings.private_key_path.trim().is_empty();

    if !has_host {
        return Err(AppError::InvalidInput(
            "Informe o host do servidor SSH.".to_string(),
        ));
    }

    if !has_user {
        return Err(AppError::InvalidInput(
            "Informe o usuário do servidor SSH.".to_string(),
        ));
    }

    if needs_key_path && !has_key_path {
        return Err(AppError::InvalidInput(
            "Informe o caminho da chave privada SSH.".to_string(),
        ));
    }

    Ok(())
}

fn describe_connect_error(
    error: &russh::Error,
    was_key_changed: &AtomicBool,
    settings: &SshSettings,
) -> AppError {
    if was_key_changed.load(Ordering::SeqCst) {
        return AppError::Connection(format!(
            "A chave do servidor SSH {} mudou desde a última conexão. Por segurança a conexão foi bloqueada.",
            settings.host
        ));
    }

    AppError::Connection(format!(
        "Não foi possível conectar no servidor SSH {}:{} ({error}).",
        settings.host, settings.port
    ))
}

async fn authenticate(
    session: &mut Handle<TrustOnFirstUse>,
    settings: &SshSettings,
    secret: &str,
) -> Result<(), AppError> {
    let failure =
        |detail: String| AppError::Connection(format!("Falha na autenticação SSH: {detail}"));

    let result = match settings.auth_method {
        SshAuthMethod::Password => session
            .authenticate_password(settings.user.clone(), secret)
            .await
            .map_err(|error| failure(error.to_string()))?,
        SshAuthMethod::PrivateKey => {
            let passphrase = Some(secret).filter(|value| !value.is_empty());
            let key = keys::load_secret_key(settings.private_key_path.trim(), passphrase).map_err(
                |error| {
                    AppError::Connection(format!(
                        "Não foi possível ler a chave privada SSH ({error})."
                    ))
                },
            )?;
            let hash_alg = session
                .best_supported_rsa_hash()
                .await
                .map_err(|error| failure(error.to_string()))?
                .flatten();

            session
                .authenticate_publickey(
                    settings.user.clone(),
                    PrivateKeyWithHashAlg::new(Arc::new(key), hash_alg),
                )
                .await
                .map_err(|error| failure(error.to_string()))?
        }
    };

    if result.success() {
        return Ok(());
    }

    Err(failure(
        "usuário, senha ou chave recusados pelo servidor.".to_string(),
    ))
}

async fn forward_connections(
    session: Handle<TrustOnFirstUse>,
    listener: TcpListener,
    remote_host: String,
    remote_port: u16,
) {
    loop {
        let Ok((mut socket, _)) = listener.accept().await else {
            break;
        };

        let channel = session
            .channel_open_direct_tcpip(
                remote_host.clone(),
                u32::from(remote_port),
                LOCAL_ADDRESS,
                0,
            )
            .await;

        match channel {
            Ok(channel) => {
                tokio::spawn(async move {
                    let mut stream = channel.into_stream();
                    let _ = tokio::io::copy_bidirectional(&mut socket, &mut stream).await;
                });
            }
            Err(error) => {
                tracing::warn!(error = %error, "failed to open the SSH forwarding channel");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings(host: &str, user: &str, method: SshAuthMethod, key: &str) -> SshSettings {
        SshSettings {
            is_enabled: true,
            host: host.to_string(),
            port: 22,
            user: user.to_string(),
            auth_method: method,
            private_key_path: key.to_string(),
        }
    }

    #[test]
    fn rejects_missing_host_and_user() {
        assert!(validate_settings(&settings("", "me", SshAuthMethod::Password, "")).is_err());
        assert!(validate_settings(&settings("h", " ", SshAuthMethod::Password, "")).is_err());
    }

    #[test]
    fn requires_key_path_for_private_key_auth() {
        assert!(validate_settings(&settings("h", "me", SshAuthMethod::PrivateKey, "")).is_err());
        assert!(validate_settings(&settings("h", "me", SshAuthMethod::PrivateKey, "k")).is_ok());
    }

    #[test]
    fn accepts_password_auth_without_key() {
        assert!(validate_settings(&settings("h", "me", SshAuthMethod::Password, "")).is_ok());
    }
}
