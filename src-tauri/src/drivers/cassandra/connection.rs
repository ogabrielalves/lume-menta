use std::{net::SocketAddr, sync::Arc, time::Duration};

use async_trait::async_trait;
use scylla::{
    client::{
        execution_profile::ExecutionProfile, session::Session, session_builder::SessionBuilder,
    },
    errors::TranslationError,
    policies::{
        address_translator::{AddressTranslator, UntranslatedPeer},
        load_balancing::DefaultPolicy,
    },
    statement::Consistency,
};

use super::errors::{connection_error, query_error};
use super::results::{read_rows, system_statement, text_at};
use super::tls::tls_config;
use crate::error::AppError;
use crate::models::{self, CassandraSettings, ConnectionParams};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

struct ContactTranslator {
    contact: SocketAddr,
    should_force_contact: bool,
}

#[async_trait]
impl AddressTranslator for ContactTranslator {
    async fn translate_address(
        &self,
        peer: &UntranslatedPeer,
    ) -> Result<SocketAddr, TranslationError> {
        Ok(reachable_address(
            peer.untranslated_address(),
            self.contact,
            self.should_force_contact,
        ))
    }
}

pub async fn open_session(params: &ConnectionParams) -> Result<Session, AppError> {
    let mut failure = AppError::Connection(format!("nenhum endereço para {}.", params.host));

    for contact in resolve(&params.host, params.port).await? {
        match connect_through(params, contact).await {
            Ok(session) => return Ok(session),
            Err(error) => failure = error,
        }
    }

    Err(failure)
}

fn reachable_address(
    advertised: SocketAddr,
    contact: SocketAddr,
    should_force_contact: bool,
) -> SocketAddr {
    let points_to_this_machine = advertised.ip().is_loopback() || advertised.ip().is_unspecified();
    let should_use_contact = should_force_contact || points_to_this_machine;

    if should_use_contact {
        contact
    } else {
        advertised
    }
}

fn driver_consistency(consistency: models::Consistency) -> Consistency {
    match consistency {
        models::Consistency::One => Consistency::One,
        models::Consistency::LocalOne => Consistency::LocalOne,
        models::Consistency::Two => Consistency::Two,
        models::Consistency::Three => Consistency::Three,
        models::Consistency::Quorum => Consistency::Quorum,
        models::Consistency::LocalQuorum => Consistency::LocalQuorum,
        models::Consistency::All => Consistency::All,
    }
}

fn execution_profile(settings: &CassandraSettings) -> ExecutionProfile {
    let mut profile =
        ExecutionProfile::builder().consistency(driver_consistency(settings.consistency));
    let datacenter = settings.datacenter.trim();
    let has_datacenter = !datacenter.is_empty();

    if has_datacenter {
        let policy = DefaultPolicy::builder()
            .prefer_datacenter(datacenter.to_string())
            .build();
        profile = profile.load_balancing_policy(policy);
    }

    profile.build()
}

async fn resolve(host: &str, port: u16) -> Result<Vec<SocketAddr>, AppError> {
    let mut addresses: Vec<SocketAddr> = tokio::net::lookup_host((host, port))
        .await
        .map_err(|error| {
            AppError::Connection(format!("não foi possível resolver {host} ({error})."))
        })?
        .collect();
    addresses.sort_by_key(SocketAddr::is_ipv6);

    Ok(addresses)
}

fn session_builder(
    params: &ConnectionParams,
    contact: SocketAddr,
    should_force_contact: bool,
) -> Result<SessionBuilder, AppError> {
    let translator = ContactTranslator {
        contact,
        should_force_contact,
    };
    let mut builder = SessionBuilder::new()
        .connection_timeout(CONNECT_TIMEOUT)
        .known_node_addr(contact)
        .default_execution_profile_handle(execution_profile(&params.cassandra).into_handle())
        .address_translator(Arc::new(translator));
    let has_user = !params.user.is_empty();

    if has_user {
        builder = builder.user(&params.user, &params.password);
    }

    let has_keyspace = !params.database.is_empty();

    if has_keyspace {
        builder = builder.use_keyspace(&params.database, true);
    }

    if params.is_ssl_enabled {
        let config = tls_config(&params.cassandra, params.should_reject_unauthorized)?;
        builder = builder.tls_context(Some(config));
    }

    Ok(builder)
}

async fn build_session(
    params: &ConnectionParams,
    contact: SocketAddr,
    should_force_contact: bool,
) -> Result<Session, AppError> {
    session_builder(params, contact, should_force_contact)?
        .build()
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to open cassandra connection");
            connection_error(error.to_string())
        })
}

async fn has_other_nodes(session: &Session) -> Result<bool, AppError> {
    let result = session
        .query_unpaged(
            system_statement("SELECT peer FROM system.peers LIMIT 1"),
            &[],
        )
        .await
        .map_err(query_error)?;

    Ok(!read_rows(result)?.1.is_empty())
}

async fn ensure_known_datacenter(session: &Session, datacenter: &str) -> Result<(), AppError> {
    let mut known = Vec::new();

    for table in ["system.local", "system.peers"] {
        let cql = format!("SELECT data_center FROM {table}");
        let result = session
            .query_unpaged(system_statement(cql), &[])
            .await
            .map_err(query_error)?;
        known.extend(read_rows(result)?.1.iter().map(|row| text_at(row, 0)));
    }

    let is_known = known.iter().any(|name| name == datacenter);

    if is_known {
        return Ok(());
    }

    known.sort_unstable();
    known.dedup();

    Err(AppError::Connection(format!(
        "o datacenter \"{datacenter}\" não existe neste cluster. Disponíveis: {}.",
        known.join(", ")
    )))
}

async fn connect_through(
    params: &ConnectionParams,
    contact: SocketAddr,
) -> Result<Session, AppError> {
    let mut without_datacenter = params.clone();
    without_datacenter.cassandra.datacenter = String::new();
    let probe = build_session(&without_datacenter, contact, true).await?;
    let datacenter = params.cassandra.datacenter.trim();
    let has_datacenter = !datacenter.is_empty();

    if has_datacenter {
        ensure_known_datacenter(&probe, datacenter).await?;
    }

    let is_remote = !contact.ip().is_loopback();
    let should_discover_nodes = is_remote && has_other_nodes(&probe).await?;

    if should_discover_nodes {
        return build_session(params, contact, false).await;
    }

    if has_datacenter {
        return build_session(params, contact, true).await;
    }

    Ok(probe)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_follows_a_remote_node_to_this_machine() {
        let address = |text: &str| text.parse::<SocketAddr>().unwrap();
        let contact = address("10.0.0.5:9042");
        let peer = address("10.0.0.6:9042");

        for advertised in ["127.0.0.1:9042", "0.0.0.0:9042", "[::1]:9042"] {
            assert_eq!(
                reachable_address(address(advertised), contact, false),
                contact
            );
        }

        assert_eq!(reachable_address(peer, contact, false), peer);
        assert_eq!(reachable_address(peer, contact, true), contact);
    }
}
