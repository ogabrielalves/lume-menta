use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Arc,
    time::{Duration, Instant},
};

use async_trait::async_trait;
use rustls::{
    client::{
        danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier},
        WebPkiServerVerifier,
    },
    crypto::{aws_lc_rs, CryptoProvider},
    pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer, ServerName, UnixTime},
    CertificateError, ClientConfig, DigitallySignedStruct, RootCertStore, SignatureScheme,
};
use scylla::{
    client::{
        execution_profile::ExecutionProfile, session::Session, session_builder::SessionBuilder,
    },
    errors::{ExecutionError, PrepareError, RequestAttemptError, TranslationError},
    policies::{
        address_translator::{AddressTranslator, UntranslatedPeer},
        load_balancing::DefaultPolicy,
    },
    response::{query_result::QueryResult as CqlResult, PagingState, PagingStateResponse},
    statement::{prepared::PreparedStatement, Consistency, Statement},
    value::{CqlValue, Row},
};
use serde_json::Value;

use super::cassandra_values::{from_text, to_json, type_name};
use super::DatabaseDriver;
use crate::error::AppError;
use crate::models::{
    self, CassandraSettings, Column, ColumnInfo, ConnectionParams, Diagram, DiagramColumn,
    DiagramTable, FilterOperator, IndexInfo, ObjectKind, QueryResult, RowChange, RowInsert, RowKey,
    SchemaObject, TableFilter, TableSort, TableStructure, TriggerInfo,
};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const PAGE_ROWS: usize = 1000;
const MAX_COUNTED_ROWS: u64 = 100_000;
const APPLIED_COLUMN: &str = "[applied]";
const COUNTER_TYPE: &str = "counter";
const PARTITION_KEY: &str = "partition_key";
const CLUSTERING_KEY: &str = "clustering";
const READ_ONLY_KEYWORDS: [&str; 5] = ["select", "list", "describe", "desc", "use"];

const COLUMNS_CQL: &str = "SELECT column_name, type, kind, position, clustering_order \
    FROM system_schema.columns WHERE keyspace_name = ? AND table_name = ?";
const TABLES_CQL: &str = "SELECT table_name FROM system_schema.tables WHERE keyspace_name = ?";
const VIEWS_CQL: &str = "SELECT view_name FROM system_schema.views WHERE keyspace_name = ?";
const VIEW_CQL: &str =
    "SELECT view_name FROM system_schema.views WHERE keyspace_name = ? AND view_name = ?";
const FUNCTIONS_CQL: &str =
    "SELECT function_name FROM system_schema.functions WHERE keyspace_name = ?";
const ALL_TRIGGERS_CQL: &str =
    "SELECT trigger_name FROM system_schema.triggers WHERE keyspace_name = ?";
const TABLE_TRIGGERS_CQL: &str = "SELECT trigger_name, options FROM system_schema.triggers \
    WHERE keyspace_name = ? AND table_name = ?";
const INDEXES_CQL: &str = "SELECT index_name, options FROM system_schema.indexes \
    WHERE keyspace_name = ? AND table_name = ?";

#[derive(Debug, Clone)]
struct ColumnMeta {
    name: String,
    type_name: String,
    kind: String,
    position: i32,
    clustering_order: String,
}

impl ColumnMeta {
    fn is_primary(&self) -> bool {
        self.kind == PARTITION_KEY || self.kind == CLUSTERING_KEY
    }

    fn sort_key(&self) -> (u8, i32, &str) {
        let group = match self.kind.as_str() {
            PARTITION_KEY => 0,
            CLUSTERING_KEY => 1,
            _ => 2,
        };

        (group, self.position, &self.name)
    }

    fn description(&self) -> Option<String> {
        match self.kind.as_str() {
            PARTITION_KEY => Some("chave de partição".to_string()),
            CLUSTERING_KEY => Some(format!("clustering {}", self.clustering_order)),
            "static" => Some("static".to_string()),
            _ => None,
        }
    }
}

struct PendingStatement {
    prepared: PreparedStatement,
    values: Vec<Option<CqlValue>>,
    failure: String,
}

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

#[derive(Debug)]
struct AcceptAnyCertificate(Arc<CryptoProvider>);

impl ServerCertVerifier for AcceptAnyCertificate {
    fn verify_server_cert(
        &self,
        _end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        let algorithms = &self.0.signature_verification_algorithms;
        rustls::crypto::verify_tls12_signature(message, cert, dss, algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        let algorithms = &self.0.signature_verification_algorithms;
        rustls::crypto::verify_tls13_signature(message, cert, dss, algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.0.signature_verification_algorithms.supported_schemes()
    }
}

#[derive(Debug)]
struct IgnoreServerName(Arc<WebPkiServerVerifier>);

impl ServerCertVerifier for IgnoreServerName {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        intermediates: &[CertificateDer<'_>],
        server_name: &ServerName<'_>,
        ocsp_response: &[u8],
        now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        let outcome =
            self.0
                .verify_server_cert(end_entity, intermediates, server_name, ocsp_response, now);

        match outcome {
            Err(rustls::Error::InvalidCertificate(
                CertificateError::NotValidForName | CertificateError::NotValidForNameContext { .. },
            )) => Ok(ServerCertVerified::assertion()),
            other => other,
        }
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.0.verify_tls12_signature(message, cert, dss)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        self.0.verify_tls13_signature(message, cert, dss)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.0.supported_verify_schemes()
    }
}

fn unreadable_file(path: &str, error: impl std::fmt::Display) -> AppError {
    AppError::Connection(format!("não foi possível ler {path} ({error})."))
}

fn read_certificates(path: &str) -> Result<Vec<CertificateDer<'static>>, AppError> {
    let certificates = CertificateDer::pem_file_iter(path)
        .map_err(|error| unreadable_file(path, error))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| unreadable_file(path, error))?;

    if certificates.is_empty() {
        return Err(unreadable_file(path, "nenhum certificado PEM no arquivo"));
    }

    Ok(certificates)
}

fn read_private_key(path: &str) -> Result<PrivateKeyDer<'static>, AppError> {
    let content = std::fs::read_to_string(path).map_err(|error| unreadable_file(path, error))?;
    let is_encrypted = content.contains("ENCRYPTED");

    if is_encrypted {
        return Err(unreadable_file(
            path,
            "chave protegida por senha não é suportada",
        ));
    }

    PrivateKeyDer::from_pem_slice(content.as_bytes()).map_err(|error| unreadable_file(path, error))
}

fn server_verifier(
    settings: &CassandraSettings,
    should_reject_unauthorized: bool,
    provider: &Arc<CryptoProvider>,
) -> Result<Arc<dyn ServerCertVerifier>, AppError> {
    if !should_reject_unauthorized {
        return Ok(Arc::new(AcceptAnyCertificate(Arc::clone(provider))));
    }

    let ca_path = settings.ca_certificate_path.trim();
    let has_own_authority = !ca_path.is_empty();
    let mut roots = RootCertStore::empty();

    if has_own_authority {
        roots.add_parsable_certificates(read_certificates(ca_path)?);
    } else {
        roots.add_parsable_certificates(rustls_native_certs::load_native_certs().certs);
    }

    let verifier =
        WebPkiServerVerifier::builder_with_provider(Arc::new(roots), Arc::clone(provider))
            .build()
            .map_err(|error| AppError::Connection(error.to_string()))?;

    if has_own_authority {
        return Ok(Arc::new(IgnoreServerName(verifier)));
    }

    Ok(verifier)
}

fn tls_config(
    settings: &CassandraSettings,
    should_reject_unauthorized: bool,
) -> Result<Arc<ClientConfig>, AppError> {
    let provider = Arc::new(aws_lc_rs::default_provider());
    let verifier = server_verifier(settings, should_reject_unauthorized, &provider)?;
    let builder = ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|error| AppError::Connection(error.to_string()))?
        .dangerous()
        .with_custom_certificate_verifier(verifier);
    let certificate_path = settings.client_certificate_path.trim();
    let key_path = settings.client_key_path.trim();

    match (certificate_path.is_empty(), key_path.is_empty()) {
        (true, true) => Ok(Arc::new(builder.with_no_client_auth())),
        (false, false) => builder
            .with_client_auth_cert(
                read_certificates(certificate_path)?,
                read_private_key(key_path)?,
            )
            .map(Arc::new)
            .map_err(|error| {
                AppError::Connection(format!("certificado de cliente inválido ({error})."))
            }),
        _ => Err(AppError::InvalidInput(
            "Informe o certificado de cliente e a chave dele, os dois juntos.".to_string(),
        )),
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

    if !datacenter.is_empty() {
        let policy = DefaultPolicy::builder()
            .prefer_datacenter(datacenter.to_string())
            .build();
        profile = profile.load_balancing_policy(policy);
    }

    profile.build()
}

fn system_statement(cql: impl Into<String>) -> Statement {
    let mut statement = Statement::new(cql);
    statement.set_consistency(Consistency::LocalOne);
    statement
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

async fn open_session(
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
    let probe = open_session(&without_datacenter, contact, true).await?;
    let datacenter = params.cassandra.datacenter.trim();
    let has_datacenter = !datacenter.is_empty();

    if has_datacenter {
        ensure_known_datacenter(&probe, datacenter).await?;
    }

    let is_remote = !contact.ip().is_loopback();
    let should_discover_nodes = is_remote && has_other_nodes(&probe).await?;

    if should_discover_nodes {
        return open_session(params, contact, false).await;
    }

    if has_datacenter {
        return open_session(params, contact, true).await;
    }

    Ok(probe)
}

fn query_error(error: ExecutionError) -> AppError {
    if let ExecutionError::LastAttemptError(RequestAttemptError::DbError(_, message)) = &error {
        return AppError::Query(message.clone());
    }

    let detail = error.to_string();
    let has_unreachable_node = detail.contains("pool is broken");

    if has_unreachable_node {
        return AppError::Query(
            "há nós do cluster fora do ar e a consistência escolhida não pôde ser atendida."
                .to_string(),
        );
    }

    AppError::Query(detail)
}

fn prepare_error(error: PrepareError) -> AppError {
    match error {
        PrepareError::AllAttemptsFailed {
            first_attempt: RequestAttemptError::DbError(_, message),
        } => AppError::Query(message),
        other => AppError::Query(other.to_string()),
    }
}

fn connection_error(detail: String) -> AppError {
    let is_rejected_login = detail.contains("Authentication failed");
    let is_missing_login = detail.contains("Authentication is required");
    let is_untrusted_certificate = detail.contains("invalid peer certificate");
    let is_plaintext_server = detail.contains("InvalidContentType");

    let is_certificate_required = detail.contains("CertificateRequired");
    let is_client_certificate_refused =
        detail.contains("UnknownCA") || detail.contains("BadCertificate");
    let was_connection_reset = detail.contains("Connection reset by peer");

    if is_certificate_required {
        return AppError::Connection(
            "o servidor exige um certificado de cliente. Informe o certificado e a chave."
                .to_string(),
        );
    }

    if is_client_certificate_refused {
        return AppError::Connection("o servidor recusou o certificado de cliente.".to_string());
    }

    if was_connection_reset {
        return AppError::Connection(
            "o servidor encerrou a conexão. Se ele exige TLS, ligue TLS / SSL.".to_string(),
        );
    }

    if is_plaintext_server {
        return AppError::Connection(
            "o servidor não usa TLS nesta porta. Desligue TLS / SSL na conexão.".to_string(),
        );
    }

    if is_rejected_login || is_missing_login {
        return AppError::Connection("usuário ou senha recusados pelo Cassandra.".to_string());
    }

    if is_untrusted_certificate {
        return AppError::Connection("o certificado TLS do servidor não é confiável.".to_string());
    }

    AppError::Connection(detail)
}

fn display_error(error: impl std::fmt::Display) -> AppError {
    AppError::Query(error.to_string())
}

fn quote_identifier(identifier: &str) -> String {
    format!("\"{}\"", identifier.replace('"', "\"\""))
}

fn qualified_name(keyspace: &str, table: &str) -> String {
    format!("{}.{}", quote_identifier(keyspace), quote_identifier(table))
}

fn strip_leading_comments(cql: &str) -> &str {
    let trimmed = cql.trim_start();
    let is_line_comment = trimmed.starts_with("--") || trimmed.starts_with("//");

    if is_line_comment {
        let rest = trimmed.split_once('\n').map_or("", |(_, rest)| rest);
        return strip_leading_comments(rest);
    }

    match trimmed.strip_prefix("/*") {
        Some(comment) => {
            strip_leading_comments(comment.split_once("*/").map_or("", |(_, rest)| rest))
        }
        None => trimmed,
    }
}

fn is_read_only_statement(cql: &str) -> bool {
    let first_word = strip_leading_comments(cql)
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    READ_ONLY_KEYWORDS.contains(&first_word.as_str())
}

fn split_list_values(value: &str) -> Vec<String> {
    value
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
        .collect()
}

#[derive(Debug, PartialEq)]
struct FilterClause {
    cql: String,
    values: Vec<String>,
}

fn build_filter_clause(
    filter: Option<&TableFilter>,
    columns: &[ColumnMeta],
) -> Result<FilterClause, AppError> {
    let empty = FilterClause {
        cql: String::new(),
        values: Vec::new(),
    };
    let Some(filter) = filter.filter(|filter| !filter.column.is_empty()) else {
        return Ok(empty);
    };

    find_column(columns, &filter.column)?;

    let quoted = quote_identifier(&filter.column);
    let operator = match filter.operator {
        FilterOperator::Equals => "=",
        FilterOperator::LessThan => "<",
        FilterOperator::LessThanOrEqual => "<=",
        FilterOperator::GreaterThan => ">",
        FilterOperator::GreaterThanOrEqual => ">=",
        FilterOperator::Like => "LIKE",
        FilterOperator::In => "IN",
        _ => {
            return Err(AppError::InvalidInput(
                "O Cassandra não suporta este operador de filtro.".to_string(),
            ))
        }
    };
    let is_list = filter.operator == FilterOperator::In;
    let values = if is_list {
        split_list_values(&filter.value)
    } else {
        vec![filter.value.clone()]
    };

    if values.is_empty() {
        return Err(AppError::InvalidInput(
            "Informe ao menos um valor, separado por vírgula.".to_string(),
        ));
    }

    let placeholders = vec!["?"; values.len()].join(", ");
    let target = if is_list {
        format!("({placeholders})")
    } else {
        placeholders
    };

    Ok(FilterClause {
        cql: format!(" WHERE {quoted} {operator} {target} ALLOW FILTERING"),
        values,
    })
}

fn find_column<'a>(columns: &'a [ColumnMeta], name: &str) -> Result<&'a ColumnMeta, AppError> {
    columns
        .iter()
        .find(|column| column.name == name)
        .ok_or_else(|| AppError::InvalidInput(format!("Coluna {name} não existe.")))
}

fn primary_key_definition(columns: &[ColumnMeta]) -> String {
    let names_of = |kind: &str| {
        columns
            .iter()
            .filter(|column| column.kind == kind)
            .map(|column| column.name.as_str())
            .collect::<Vec<_>>()
    };
    let partition = names_of(PARTITION_KEY).join(", ");
    let clustering = names_of(CLUSTERING_KEY);
    let mut parts = vec![format!("({partition})")];
    parts.extend(clustering.into_iter().map(str::to_string));

    format!("PRIMARY KEY ({})", parts.join(", "))
}

fn build_update_cql(keyspace: &str, table: &str, column: &str, key_columns: &[&str]) -> String {
    format!(
        "UPDATE {} SET {} = ? WHERE {} IF EXISTS",
        qualified_name(keyspace, table),
        quote_identifier(column),
        key_conditions(key_columns)
    )
}

fn build_delete_cql(keyspace: &str, table: &str, key_columns: &[&str]) -> String {
    format!(
        "DELETE FROM {} WHERE {} IF EXISTS",
        qualified_name(keyspace, table),
        key_conditions(key_columns)
    )
}

fn build_insert_cql(keyspace: &str, table: &str, columns: &[&str]) -> String {
    let names = columns
        .iter()
        .map(|column| quote_identifier(column))
        .collect::<Vec<_>>()
        .join(", ");
    let placeholders = vec!["?"; columns.len()].join(", ");

    format!(
        "INSERT INTO {} ({names}) VALUES ({placeholders}) IF NOT EXISTS",
        qualified_name(keyspace, table)
    )
}

fn key_conditions(key_columns: &[&str]) -> String {
    key_columns
        .iter()
        .map(|column| format!("{} = ?", quote_identifier(column)))
        .collect::<Vec<_>>()
        .join(" AND ")
}

fn ensure_full_primary_key(columns: &[ColumnMeta], key_columns: &[&str]) -> Result<(), AppError> {
    let mut primary: Vec<&str> = columns
        .iter()
        .filter(|column| column.is_primary())
        .map(|column| column.name.as_str())
        .collect();
    let mut informed = key_columns.to_vec();
    primary.sort_unstable();
    informed.sort_unstable();
    let is_full_key = !primary.is_empty() && primary == informed;

    if is_full_key {
        return Ok(());
    }

    Err(AppError::InvalidInput(
        "A operação exige a chave primária completa da tabela.".to_string(),
    ))
}

fn bind_values(
    prepared: &PreparedStatement,
    texts: &[Option<&str>],
) -> Result<Vec<Option<CqlValue>>, AppError> {
    prepared
        .get_variable_col_specs()
        .iter()
        .zip(texts)
        .map(|(spec, text)| match text {
            Some(text) => {
                let column_type = spec.typ();
                let is_text = matches!(type_name(column_type).as_str(), "text" | "ascii");
                let should_become_null = text.is_empty() && !is_text;

                if should_become_null {
                    return Ok(None);
                }

                from_text(column_type, text).map(Some)
            }
            None => Ok(None),
        })
        .collect()
}

fn read_rows(result: CqlResult) -> Result<(Vec<Column>, Vec<Row>), AppError> {
    let rows_result = result.into_rows_result().map_err(display_error)?;
    let columns = rows_result
        .column_specs()
        .iter()
        .map(|spec| Column {
            name: spec.name().to_string(),
            type_name: type_name(spec.typ()),
        })
        .collect();
    let rows = rows_result
        .rows::<Row>()
        .map_err(display_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(display_error)?;

    Ok((columns, rows))
}

fn to_json_row(row: &Row) -> Vec<Value> {
    row.columns
        .iter()
        .map(|value| to_json(value.as_ref()))
        .collect()
}

fn text_at(row: &Row, index: usize) -> String {
    match row.columns.get(index) {
        Some(Some(CqlValue::Text(text) | CqlValue::Ascii(text))) => text.clone(),
        _ => String::new(),
    }
}

fn options_at(row: &Row, index: usize) -> HashMap<String, String> {
    let Some(Some(CqlValue::Map(entries))) = row.columns.get(index) else {
        return HashMap::new();
    };

    entries
        .iter()
        .filter_map(|(key, value)| Some((key.as_text()?.clone(), value.as_text()?.clone())))
        .collect()
}

fn was_applied(result: CqlResult) -> Result<bool, AppError> {
    let (columns, rows) = read_rows(result)?;
    let index = columns
        .iter()
        .position(|column| column.name == APPLIED_COLUMN);
    let value = index.and_then(|index| rows.first()?.columns.get(index)?.as_ref());

    Ok(value.and_then(CqlValue::as_boolean).unwrap_or(false))
}

pub struct CassandraDriver {
    session: Session,
    is_read_only: bool,
}

impl CassandraDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let mut failure = AppError::Connection(format!("nenhum endereço para {}.", params.host));

        for contact in resolve(&params.host, params.port).await? {
            match connect_through(params, contact).await {
                Ok(session) => {
                    return Ok(Self {
                        session,
                        is_read_only: params.is_read_only,
                    })
                }
                Err(error) => failure = error,
            }
        }

        Err(failure)
    }

    fn ensure_writable(&self) -> Result<(), AppError> {
        if !self.is_read_only {
            return Ok(());
        }

        Err(AppError::InvalidInput(
            "Esta conexão é somente leitura.".to_string(),
        ))
    }

    async fn rows(&self, cql: &str, values: &[&str]) -> Result<Vec<Row>, AppError> {
        let result = self
            .session
            .query_unpaged(system_statement(cql), values)
            .await
            .map_err(query_error)?;

        Ok(read_rows(result)?.1)
    }

    async fn names(&self, cql: &str, keyspace: &str) -> Result<Vec<String>, AppError> {
        let rows = self.rows(cql, &[keyspace]).await?;

        Ok(rows.iter().map(|row| text_at(row, 0)).collect())
    }

    async fn load_columns(&self, keyspace: &str, table: &str) -> Result<Vec<ColumnMeta>, AppError> {
        let rows = self.rows(COLUMNS_CQL, &[keyspace, table]).await?;
        let mut columns: Vec<ColumnMeta> = rows
            .iter()
            .map(|row| ColumnMeta {
                name: text_at(row, 0),
                type_name: text_at(row, 1),
                kind: text_at(row, 2),
                position: row
                    .columns
                    .get(3)
                    .and_then(|value| value.as_ref()?.as_int())
                    .unwrap_or(0),
                clustering_order: text_at(row, 4),
            })
            .collect();

        if columns.is_empty() {
            return Err(AppError::InvalidInput(format!(
                "Tabela {keyspace}.{table} não encontrada."
            )));
        }

        columns.sort_by(|a, b| a.sort_key().cmp(&b.sort_key()));

        Ok(columns)
    }

    async fn prepare(&self, cql: String) -> Result<PreparedStatement, AppError> {
        self.session.prepare(cql).await.map_err(prepare_error)
    }

    async fn pending(
        &self,
        cql: String,
        texts: &[Option<&str>],
        failure: String,
    ) -> Result<PendingStatement, AppError> {
        let prepared = self.prepare(cql).await?;
        let values = bind_values(&prepared, texts)?;

        Ok(PendingStatement {
            prepared,
            values,
            failure,
        })
    }

    async fn run_pending(&self, statements: Vec<PendingStatement>) -> Result<u64, AppError> {
        let mut applied_count = 0;

        for statement in statements {
            let outcome = self
                .session
                .execute_unpaged(&statement.prepared, &statement.values)
                .await
                .map_err(query_error)
                .and_then(was_applied)
                .and_then(|is_applied| {
                    if is_applied {
                        Ok(())
                    } else {
                        Err(AppError::InvalidInput(statement.failure))
                    }
                });

            if let Err(error) = outcome {
                let has_partial_changes = applied_count > 0;

                if has_partial_changes {
                    return Err(AppError::InvalidInput(format!(
                        "{error} Atenção: {applied_count} alteração(ões) anterior(es) já foram gravadas, pois o Cassandra não tem transações. Recarregue os dados."
                    )));
                }

                return Err(error);
            }

            applied_count += 1;
        }

        Ok(applied_count)
    }

    async fn for_each_row(
        &self,
        select_cql: String,
        values: &[String],
        mut visit: impl FnMut(Row) -> bool + Send,
    ) -> Result<Vec<Column>, AppError> {
        let mut prepared = self.prepare(select_cql).await?;
        prepared.set_page_size(PAGE_ROWS as i32);
        let texts: Vec<Option<&str>> = values.iter().map(|value| Some(value.as_str())).collect();
        let bound = bind_values(&prepared, &texts)?;
        let mut paging_state = PagingState::start();

        loop {
            let (result, next) = self
                .session
                .execute_single_page(&prepared, &bound, paging_state)
                .await
                .map_err(query_error)?;
            let (columns, rows) = read_rows(result)?;

            for row in rows {
                let should_continue = visit(row);

                if !should_continue {
                    return Ok(columns);
                }
            }

            match next {
                PagingStateResponse::HasMorePages { state } => paging_state = state,
                PagingStateResponse::NoMorePages => return Ok(columns),
            }
        }
    }
}

#[async_trait]
impl DatabaseDriver for CassandraDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        let rows = self
            .rows("SELECT release_version FROM system.local", &[])
            .await?;
        let version = rows.first().map(|row| text_at(row, 0)).unwrap_or_default();

        Ok(format!("Cassandra {version}"))
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        Err(AppError::Query(
            "O Cassandra não informa o tamanho total do keyspace.".to_string(),
        ))
    }

    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
        let is_write = !is_read_only_statement(sql);

        if is_write {
            self.ensure_writable()?;
        }

        let start = Instant::now();
        let mut statement = Statement::new(sql);
        statement.set_page_size(i32::try_from(limit.clamp(1, PAGE_ROWS)).unwrap_or(1));
        let mut paging_state = PagingState::start();
        let mut columns = Vec::new();
        let mut rows: Vec<Vec<Value>> = Vec::new();
        let mut has_more = false;

        loop {
            let (result, next) = self
                .session
                .query_single_page(statement.clone(), &[], paging_state)
                .await
                .map_err(query_error)?;
            let is_without_rows = result.result_not_rows().is_ok();

            if is_without_rows {
                break;
            }

            let (page_columns, page_rows) = read_rows(result)?;
            columns = page_columns;
            let room = limit.saturating_sub(rows.len());
            let has_overflow = page_rows.len() > room;
            rows.extend(page_rows.iter().take(room).map(to_json_row));

            let PagingStateResponse::HasMorePages { state } = next else {
                has_more = has_overflow;
                break;
            };

            let is_full = rows.len() >= limit;

            if is_full {
                has_more = true;
                break;
            }

            paging_state = state;
        }

        Ok(QueryResult {
            columns,
            rows,
            affected_rows: 0,
            elapsed_ms: start.elapsed().as_millis() as u64,
            has_more,
        })
    }

    async fn list_objects(&self, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
        let sources = [
            (TABLES_CQL, ObjectKind::Table),
            (VIEWS_CQL, ObjectKind::View),
            (FUNCTIONS_CQL, ObjectKind::Function),
            (ALL_TRIGGERS_CQL, ObjectKind::Trigger),
        ];
        let mut objects = Vec::new();

        for (cql, kind) in sources {
            let mut names = self.names(cql, schema).await?;
            names.sort_unstable();
            names.dedup();
            objects.extend(names.into_iter().map(|name| SchemaObject { name, kind }));
        }

        Ok(objects)
    }

    async fn fetch_table_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
        sort: Option<&TableSort>,
        limit: u32,
        offset: u32,
    ) -> Result<QueryResult, AppError> {
        if sort.is_some() {
            return Err(AppError::InvalidInput(
                "O Cassandra não permite ordenar a tabela por qualquer coluna.".to_string(),
            ));
        }

        let start = Instant::now();
        let metadata = self.load_columns(schema, table).await?;
        let clause = build_filter_clause(filter, &metadata)?;
        let select_list = metadata
            .iter()
            .map(|column| quote_identifier(&column.name))
            .collect::<Vec<_>>()
            .join(", ");
        let cql = format!(
            "SELECT {select_list} FROM {}{}",
            qualified_name(schema, table),
            clause.cql
        );
        let page_size = limit as usize;
        let mut remaining_offset = offset;
        let mut rows: Vec<Vec<Value>> = Vec::new();
        let mut has_more = false;

        self.for_each_row(cql, &clause.values, |row| {
            if remaining_offset > 0 {
                remaining_offset -= 1;
                return true;
            }

            let is_full = rows.len() >= page_size;

            if is_full {
                has_more = true;
                return false;
            }

            rows.push(to_json_row(&row));
            true
        })
        .await?;

        let columns = metadata
            .into_iter()
            .map(|column| Column {
                name: column.name,
                type_name: column.type_name,
            })
            .collect();

        Ok(QueryResult {
            columns,
            rows,
            affected_rows: 0,
            elapsed_ms: start.elapsed().as_millis() as u64,
            has_more,
        })
    }

    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
    ) -> Result<u64, AppError> {
        let metadata = self.load_columns(schema, table).await?;
        let clause = build_filter_clause(filter, &metadata)?;
        let first_key = metadata
            .first()
            .map(|column| quote_identifier(&column.name))
            .unwrap_or_default();
        let cql = format!(
            "SELECT {first_key} FROM {}{}",
            qualified_name(schema, table),
            clause.cql
        );
        let mut total = 0;

        self.for_each_row(cql, &clause.values, |_| {
            total += 1;
            total <= MAX_COUNTED_ROWS
        })
        .await?;

        let is_too_large = total > MAX_COUNTED_ROWS;

        if is_too_large {
            return Err(AppError::Query(
                "Tabela grande demais para contar as linhas.".to_string(),
            ));
        }

        Ok(total)
    }

    async fn describe_table(&self, schema: &str, table: &str) -> Result<TableStructure, AppError> {
        let metadata = self.load_columns(schema, table).await?;
        let index_rows = self.rows(INDEXES_CQL, &[schema, table]).await?;
        let trigger_rows = self.rows(TABLE_TRIGGERS_CQL, &[schema, table]).await?;

        let primary = IndexInfo {
            name: "PRIMARY".to_string(),
            definition: primary_key_definition(&metadata),
            is_unique: true,
            is_primary: true,
        };
        let secondary = index_rows.iter().map(|row| {
            let name = text_at(row, 0);
            let target = options_at(row, 1).remove("target").unwrap_or_default();

            IndexInfo {
                definition: format!(
                    "CREATE INDEX {} ON {} ({target})",
                    quote_identifier(&name),
                    qualified_name(schema, table)
                ),
                name,
                is_unique: false,
                is_primary: false,
            }
        });
        let indexes = std::iter::once(primary).chain(secondary).collect();

        let triggers = trigger_rows
            .iter()
            .map(|row| {
                let name = text_at(row, 0);
                let class = options_at(row, 1).remove("class").unwrap_or_default();

                TriggerInfo {
                    definition: format!(
                        "CREATE TRIGGER {} ON {} USING '{class}'",
                        quote_identifier(&name),
                        qualified_name(schema, table)
                    ),
                    name,
                }
            })
            .collect();

        let columns = metadata
            .into_iter()
            .map(|column| ColumnInfo {
                is_primary: column.is_primary(),
                is_nullable: !column.is_primary(),
                comment: column.description(),
                default_value: None,
                name: column.name,
                type_name: column.type_name,
            })
            .collect();

        Ok(TableStructure {
            columns,
            indexes,
            relations: Vec::new(),
            triggers,
        })
    }

    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError> {
        let is_view = !self.rows(VIEW_CQL, &[schema, table]).await?.is_empty();
        let target = if is_view {
            "MATERIALIZED VIEW"
        } else {
            "TABLE"
        };
        let cql = format!("DESCRIBE {target} {}", qualified_name(schema, table));
        let result = self
            .session
            .query_unpaged(system_statement(cql), &[])
            .await
            .map_err(query_error)?;
        let (columns, rows) = read_rows(result)?;
        let index = columns
            .iter()
            .position(|column| column.name == "create_statement");
        let statements: Vec<String> = index
            .map(|index| rows.iter().map(|row| text_at(row, index)).collect())
            .unwrap_or_default();

        Ok(statements.join("\n\n"))
    }

    async fn get_diagram(&self, schema: &str, table: &str) -> Result<Diagram, AppError> {
        let columns = self
            .load_columns(schema, table)
            .await?
            .into_iter()
            .map(|column| DiagramColumn {
                is_primary: column.is_primary(),
                is_foreign: false,
                name: column.name,
                type_name: column.type_name,
            })
            .collect();

        Ok(Diagram {
            focus_table: table.to_string(),
            tables: vec![DiagramTable {
                name: table.to_string(),
                columns,
            }],
            relations: Vec::new(),
        })
    }

    async fn apply_changes(
        &self,
        schema: &str,
        table: &str,
        changes: &[RowChange],
        inserts: &[RowInsert],
    ) -> Result<u64, AppError> {
        self.ensure_writable()?;
        let columns = self.load_columns(schema, table).await?;
        let is_counter_table = columns
            .iter()
            .any(|column| column.type_name == COUNTER_TYPE);

        if is_counter_table {
            return Err(AppError::InvalidInput(
                "Tabelas com counter só aceitam incrementos. Use o editor de consultas."
                    .to_string(),
            ));
        }

        let mut statements = Vec::with_capacity(changes.len() + inserts.len());

        for change in changes {
            find_column(&columns, &change.column)?;
            let key_columns: Vec<&str> = change.key.iter().map(|key| key.column.as_str()).collect();
            ensure_full_primary_key(&columns, &key_columns)?;
            let mut texts = vec![change.value.as_deref()];
            texts.extend(change.key.iter().map(|key| Some(key.value.as_str())));
            let cql = build_update_cql(schema, table, &change.column, &key_columns);
            let failure =
                "A linha não foi encontrada. Recarregue os dados e tente de novo.".to_string();

            statements.push(self.pending(cql, &texts, failure).await?);
        }

        for insert in inserts {
            for value in &insert.values {
                find_column(&columns, &value.column)?;
            }

            let filled: Vec<_> = insert
                .values
                .iter()
                .filter(|value| value.value.is_some())
                .collect();
            let names: Vec<&str> = filled.iter().map(|value| value.column.as_str()).collect();
            let has_full_key = columns
                .iter()
                .filter(|column| column.is_primary())
                .all(|column| names.contains(&column.name.as_str()));

            if !has_full_key {
                return Err(AppError::InvalidInput(
                    "Preencha todas as colunas da chave primária da nova linha.".to_string(),
                ));
            }

            let texts: Vec<Option<&str>> =
                filled.iter().map(|value| value.value.as_deref()).collect();
            let cql = build_insert_cql(schema, table, &names);
            let failure = "Já existe uma linha com essa chave primária.".to_string();

            statements.push(self.pending(cql, &texts, failure).await?);
        }

        self.run_pending(statements).await
    }

    async fn delete_rows(
        &self,
        schema: &str,
        table: &str,
        rows: &[RowKey],
    ) -> Result<u64, AppError> {
        self.ensure_writable()?;
        let columns = self.load_columns(schema, table).await?;
        let mut statements = Vec::with_capacity(rows.len());

        for row in rows {
            let key_columns: Vec<&str> = row.key.iter().map(|key| key.column.as_str()).collect();
            ensure_full_primary_key(&columns, &key_columns)?;
            let texts: Vec<Option<&str>> =
                row.key.iter().map(|key| Some(key.value.as_str())).collect();
            let cql = build_delete_cql(schema, table, &key_columns);
            let failure = "Uma das linhas não foi encontrada. Recarregue os dados e tente de novo."
                .to_string();

            statements.push(self.pending(cql, &texts, failure).await?);
        }

        self.run_pending(statements).await
    }

    async fn close(&self) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    fn column(name: &str, kind: &str, position: i32) -> ColumnMeta {
        ColumnMeta {
            name: name.to_string(),
            type_name: "int".to_string(),
            kind: kind.to_string(),
            position,
            clustering_order: "asc".to_string(),
        }
    }

    fn filter(operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: "id".to_string(),
            operator,
            value: value.to_string(),
        }
    }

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

    #[test]
    fn requires_client_certificate_and_key_together() {
        let settings = CassandraSettings {
            client_certificate_path: "client.pem".to_string(),
            ..Default::default()
        };

        let result = tls_config(&settings, false);

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn names_the_certificate_file_it_cannot_read() {
        let settings = CassandraSettings {
            ca_certificate_path: "missing-ca.pem".to_string(),
            ..Default::default()
        };

        let message = tls_config(&settings, true).unwrap_err().to_string();

        assert!(message.contains("missing-ca.pem"), "{message}");
    }

    #[test]
    fn explains_tls_failures() {
        let message = |detail: &str| connection_error(detail.to_string()).to_string();

        assert!(message("fatal alert: CertificateRequired").contains("exige um certificado"));
        assert!(message("fatal alert: UnknownCA").contains("recusou o certificado"));
        assert!(message("InvalidContentType").contains("não usa TLS"));
    }

    #[test]
    fn allows_only_reads_on_read_only_statements() {
        assert!(is_read_only_statement("SELECT * FROM t"));
        assert!(is_read_only_statement(
            "-- nota\n/* outra */ describe tables"
        ));
        assert!(!is_read_only_statement("/* select */ DELETE FROM t"));
        assert!(!is_read_only_statement("BEGIN BATCH APPLY BATCH"));
    }

    #[test]
    fn builds_filters_cql_can_run() {
        let columns = [column("id", PARTITION_KEY, 0)];
        let clause =
            build_filter_clause(Some(&filter(FilterOperator::In, "1, 2")), &columns).unwrap();

        assert_eq!(clause.cql, " WHERE \"id\" IN (?, ?) ALLOW FILTERING");
        assert!(build_filter_clause(Some(&filter(FilterOperator::IsNull, "")), &columns).is_err());
    }

    #[test]
    fn builds_conditional_writes() {
        assert_eq!(
            build_update_cql("ks", "t", "name", &["id"]),
            "UPDATE \"ks\".\"t\" SET \"name\" = ? WHERE \"id\" = ? IF EXISTS"
        );
        assert_eq!(
            build_insert_cql("ks", "t", &["id", "name"]),
            "INSERT INTO \"ks\".\"t\" (\"id\", \"name\") VALUES (?, ?) IF NOT EXISTS"
        );
        assert_eq!(
            build_delete_cql("ks", "t", &["id", "at"]),
            "DELETE FROM \"ks\".\"t\" WHERE \"id\" = ? AND \"at\" = ? IF EXISTS"
        );
    }

    #[test]
    fn describes_the_primary_key_and_requires_all_of_it() {
        let columns = [
            column("tenant", PARTITION_KEY, 0),
            column("day", PARTITION_KEY, 1),
            column("at", CLUSTERING_KEY, 0),
            column("note", "regular", -1),
        ];

        assert_eq!(
            primary_key_definition(&columns),
            "PRIMARY KEY ((tenant, day), at)"
        );
        assert!(ensure_full_primary_key(&columns, &["at", "day", "tenant"]).is_ok());
        assert!(ensure_full_primary_key(&columns, &["tenant", "day"]).is_err());
    }
}

#[cfg(test)]
mod integration_tests {
    use serde_json::json;

    use super::*;
    use crate::models::{ColumnValue, KeyValue, SshSettings};

    fn params(password: &str, keyspace: &str) -> ConnectionParams {
        ConnectionParams {
            engine: "cassandra".to_string(),
            ssh: SshSettings::default(),
            cassandra: Default::default(),
            ssh_secret: String::new(),
            host: "localhost".to_string(),
            port: 9042,
            user: "cassandra".to_string(),
            password: password.to_string(),
            database: keyspace.to_string(),
            is_ssl_enabled: false,
            should_reject_unauthorized: false,
            is_read_only: false,
        }
    }

    fn test_password() -> Option<String> {
        std::env::var("LUME_CASSANDRA_TEST_PASSWORD").ok()
    }

    async fn run(driver: &CassandraDriver, cql: &str) -> QueryResult {
        driver
            .execute_query(cql, 1000)
            .await
            .unwrap_or_else(|error| panic!("{cql}: {error}"))
    }

    async fn prepare_keyspace(keyspace: &str, statements: &[&str]) -> Option<CassandraDriver> {
        let password = test_password()?;
        let admin = CassandraDriver::connect(&params(&password, ""))
            .await
            .unwrap();
        run(&admin, &format!("DROP KEYSPACE IF EXISTS {keyspace}")).await;
        run(
            &admin,
            &format!(
                "CREATE KEYSPACE {keyspace} WITH replication = \
                {{'class': 'SimpleStrategy', 'replication_factor': 1}}"
            ),
        )
        .await;
        let driver = CassandraDriver::connect(&params(&password, keyspace))
            .await
            .unwrap();

        for statement in statements {
            run(&driver, statement).await;
        }

        Some(driver)
    }

    fn pairs(values: &[(&str, &str)]) -> Vec<KeyValue> {
        values
            .iter()
            .map(|(column, value)| KeyValue {
                column: column.to_string(),
                value: value.to_string(),
            })
            .collect()
    }

    fn insert(values: &[(&str, &str)]) -> RowInsert {
        RowInsert {
            values: values
                .iter()
                .map(|(column, value)| ColumnValue {
                    column: column.to_string(),
                    value: Some(value.to_string()),
                })
                .collect(),
        }
    }

    fn change(key: &[(&str, &str)], column: &str, value: Option<&str>) -> RowChange {
        RowChange {
            key: pairs(key),
            column: column.to_string(),
            value: value.map(str::to_string),
        }
    }

    fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: column.to_string(),
            operator,
            value: value.to_string(),
        }
    }

    fn cell<'a>(result: &'a QueryResult, row: usize, column: &str) -> &'a Value {
        let index = result
            .columns
            .iter()
            .position(|item| item.name == column)
            .unwrap();
        &result.rows[row][index]
    }

    #[tokio::test]
    async fn stays_on_a_remote_node_that_advertises_localhost() {
        let Ok(host) = std::env::var("LUME_CASSANDRA_LOOPBACK_HOST") else {
            return;
        };
        let mut remote = params("", "");
        remote.host = host;
        remote.user = String::new();

        let driver = CassandraDriver::connect(&remote).await.unwrap();
        let local = run(&driver, "SELECT cluster_name FROM system.local").await;
        assert_eq!(local.rows[0][0], json!("lume-remote"));

        remote.is_ssl_enabled = true;
        let message = CassandraDriver::connect(&remote)
            .await
            .err()
            .unwrap()
            .to_string();
        assert!(message.contains("não usa TLS"), "{message}");
    }

    #[tokio::test]
    async fn connects_with_credentials_and_tls() {
        let Some(password) = test_password() else {
            return;
        };

        let driver = CassandraDriver::connect(&params(&password, ""))
            .await
            .unwrap();
        let version = driver.server_version().await.unwrap();
        println!("version: {version}");
        assert!(version.starts_with("Cassandra 5"));

        let wrong = CassandraDriver::connect(&params("errada", "")).await;
        let message = wrong.err().unwrap().to_string();
        assert!(message.contains("usuário ou senha"), "{message}");
        let mut anonymous = params(&password, "");
        anonymous.user = String::new();
        let refused = CassandraDriver::connect(&anonymous).await.err().unwrap();
        assert!(
            refused.to_string().contains("usuário ou senha"),
            "{refused}"
        );
        assert!(CassandraDriver::connect(&params(&password, "nao_existe"))
            .await
            .is_err());

        let mut encrypted = params(&password, "");
        encrypted.is_ssl_enabled = true;
        let driver = CassandraDriver::connect(&encrypted).await.unwrap();
        assert!(driver.server_version().await.is_ok());
        let clients = run(&driver, "SELECT * FROM system_views.clients").await;
        let has_encrypted_client =
            (0..clients.rows.len()).any(|row| cell(&clients, row, "ssl_enabled") == &json!(true));
        assert!(has_encrypted_client);

        encrypted.should_reject_unauthorized = true;
        let rejected = CassandraDriver::connect(&encrypted).await;
        let message = rejected.err().unwrap().to_string();
        assert!(message.contains("certificado TLS"), "{message}");
    }

    #[tokio::test]
    async fn inserts_reads_updates_and_deletes_every_type() {
        let Some(driver) = prepare_keyspace(
            "lume_types",
            &[
                "CREATE TYPE address (street text, number int)",
                "CREATE TABLE everything (id int, at timestamp, name text, a ascii, flag boolean, \
                tiny tinyint, small smallint, big bigint, f float, d double, dec decimal, \
                vi varint, u uuid, tu timeuuid, ip inet, raw blob, day date, clock time, \
                dur duration, tags set<text>, nums list<int>, attrs map<text, int>, \
                home frozen<address>, pair tuple<int, text>, vec vector<float, 2>, \
                PRIMARY KEY (id, at))",
            ],
        )
        .await
        else {
            return;
        };
        let keyspace = "lume_types";
        let values = [
            ("id", "1"),
            ("at", "2026-12-07 10:30:00.123"),
            ("name", "Ana 'aspas' ção"),
            ("a", "abc"),
            ("flag", "true"),
            ("tiny", "-5"),
            ("small", "300"),
            ("big", "9223372036854775807"),
            ("f", "1.5"),
            ("d", "2.25"),
            ("dec", "12345.6789"),
            ("vi", "123456789012345678901234567890"),
            ("u", "550e8400-e29b-41d4-a716-446655440000"),
            ("tu", "8e14e760-b2a1-11ee-a506-0242ac120002"),
            ("ip", "192.168.0.1"),
            ("raw", "0x0102ff"),
            ("day", "2026-12-07"),
            ("clock", "23:59:59.999"),
            ("dur", "1mo2d3000000000ns"),
            ("tags", r#"["a","b"]"#),
            ("nums", "[3,1,2]"),
            ("attrs", r#"{"x":1}"#),
            ("home", r#"{"street":"Rua A","number":10}"#),
            ("pair", r#"[7,"sete"]"#),
            ("vec", "[0.5,1.5]"),
        ];

        let applied = driver
            .apply_changes(keyspace, "everything", &[], &[insert(&values)])
            .await
            .unwrap();
        assert_eq!(applied, 1);

        let page = driver
            .fetch_table_rows(keyspace, "everything", None, None, 10, 0)
            .await
            .unwrap();
        assert_eq!(page.rows.len(), 1);
        assert_eq!(page.columns[0].name, "id");
        assert_eq!(page.columns[1].name, "at");

        for (column, text) in values {
            let shown = match cell(&page, 0, column) {
                Value::String(value) => value.clone(),
                other => other.to_string(),
            };
            let expected: Value = serde_json::from_str(text).unwrap_or_else(|_| json!(text));
            let actual: Value = serde_json::from_str(&shown).unwrap_or_else(|_| json!(shown));
            assert_eq!(actual, expected, "column {column}");
        }

        let key = [("id", "1"), ("at", "2026-12-07 10:30:00.123")];
        let duplicated = driver
            .apply_changes(keyspace, "everything", &[], &[insert(&values)])
            .await;
        assert!(duplicated.unwrap_err().to_string().contains("Já existe"));

        let updates: Vec<RowChange> = values
            .iter()
            .filter(|(column, _)| !["id", "at"].contains(column))
            .map(|(column, value)| change(&key, column, Some(value)))
            .collect();
        assert_eq!(
            driver
                .apply_changes(keyspace, "everything", &updates, &[])
                .await
                .unwrap(),
            23
        );

        driver
            .apply_changes(
                keyspace,
                "everything",
                &[
                    change(&key, "name", Some("Bia")),
                    change(&key, "small", None),
                    change(&key, "tiny", Some("")),
                ],
                &[],
            )
            .await
            .unwrap();
        let updated = run(&driver, "SELECT * FROM everything").await;
        assert_eq!(cell(&updated, 0, "name"), &json!("Bia"));
        assert_eq!(cell(&updated, 0, "small"), &Value::Null);
        assert_eq!(cell(&updated, 0, "tiny"), &Value::Null);

        let invalid = driver
            .apply_changes(
                keyspace,
                "everything",
                &[
                    change(&key, "name", Some("não grava")),
                    change(&key, "flag", Some("talvez")),
                ],
                &[],
            )
            .await;
        assert!(invalid.is_err());
        let untouched = run(&driver, "SELECT name FROM everything").await;
        assert_eq!(cell(&untouched, 0, "name"), &json!("Bia"));

        let missing = [("id", "99"), ("at", "2026-12-07 10:30:00.123")];
        let ghost = driver
            .apply_changes(
                keyspace,
                "everything",
                &[change(&missing, "name", Some("x"))],
                &[],
            )
            .await;
        assert!(ghost
            .unwrap_err()
            .to_string()
            .contains("não foi encontrada"));

        let partial = driver
            .apply_changes(
                keyspace,
                "everything",
                &[
                    change(&key, "name", Some("Caio")),
                    change(&missing, "name", Some("x")),
                ],
                &[],
            )
            .await;
        assert!(partial
            .unwrap_err()
            .to_string()
            .contains("já foram gravadas"));

        let half_key = [RowKey {
            key: pairs(&[("id", "1")]),
        }];
        assert!(driver
            .delete_rows(keyspace, "everything", &half_key)
            .await
            .is_err());
        let full_key = [RowKey { key: pairs(&key) }];
        assert_eq!(
            driver
                .delete_rows(keyspace, "everything", &full_key)
                .await
                .unwrap(),
            1
        );
        assert!(driver
            .delete_rows(keyspace, "everything", &full_key)
            .await
            .is_err());
        assert_eq!(
            driver
                .count_rows(keyspace, "everything", None)
                .await
                .unwrap(),
            0
        );
    }

    #[tokio::test]
    async fn pages_filters_describes_and_runs_queries() {
        let Some(driver) = prepare_keyspace(
            "lume_shop",
            &[
                "CREATE TABLE \"Products\" (id int PRIMARY KEY, name text, price int)",
                "CREATE INDEX by_name ON \"Products\" (name)",
                "CREATE MATERIALIZED VIEW by_price AS SELECT * FROM \"Products\" \
                WHERE price IS NOT NULL AND id IS NOT NULL PRIMARY KEY (price, id)",
                "CREATE FUNCTION double_it(x int) CALLED ON NULL INPUT RETURNS int \
                LANGUAGE java AS 'return x == null ? null : x * 2;'",
                "CREATE TABLE hits (page text PRIMARY KEY, total counter)",
                "UPDATE hits SET total = total + 1 WHERE page = 'home'",
            ],
        )
        .await
        else {
            return;
        };
        let keyspace = "lume_shop";
        let inserts: Vec<RowInsert> = (1..=250)
            .map(|id| {
                let id = id.to_string();
                insert(&[("id", &id), ("name", "item"), ("price", &id)])
            })
            .collect();
        driver
            .apply_changes(keyspace, "Products", &[], &inserts)
            .await
            .unwrap();

        let objects = driver.list_objects(keyspace).await.unwrap();
        let has = |name: &str, kind: ObjectKind| {
            objects
                .iter()
                .any(|object| object.name == name && object.kind == kind)
        };
        assert!(has("Products", ObjectKind::Table));
        assert!(has("by_price", ObjectKind::View));
        assert!(has("double_it", ObjectKind::Function));

        let mut seen = std::collections::BTreeSet::new();

        for (offset, expected, has_more) in [(0, 100, true), (100, 100, true), (200, 50, false)] {
            let page = driver
                .fetch_table_rows(keyspace, "Products", None, None, 100, offset)
                .await
                .unwrap();
            assert_eq!((page.rows.len(), page.has_more), (expected, has_more));
            seen.extend(page.rows.iter().map(|row| row[0].to_string()));
        }
        assert_eq!(seen.len(), 250);
        assert_eq!(
            driver.count_rows(keyspace, "Products", None).await.unwrap(),
            250
        );

        for (column, operator, value, expected) in [
            ("id", FilterOperator::Equals, "7", 1),
            ("id", FilterOperator::In, "1, 2, 3", 3),
            ("price", FilterOperator::GreaterThan, "240", 10),
            ("price", FilterOperator::LessThanOrEqual, "5", 5),
            ("name", FilterOperator::Equals, "item", 250),
            ("price", FilterOperator::In, "1,2", 2),
        ] {
            let applied = filter(column, operator, value);
            let total = driver
                .count_rows(keyspace, "Products", Some(&applied))
                .await
                .unwrap_or_else(|error| panic!("{column} {operator:?}: {error}"));
            assert_eq!(total, expected, "{column} {operator:?} {value}");
        }

        let like = filter("name", FilterOperator::Like, "it%");
        let unsupported_like = driver.count_rows(keyspace, "Products", Some(&like)).await;
        println!("like without SASI: {unsupported_like:?}");

        let limited = driver
            .execute_query("SELECT * FROM \"Products\";", 30)
            .await
            .unwrap();
        assert_eq!((limited.rows.len(), limited.has_more), (30, true));
        let everything = run(&driver, "SELECT * FROM \"Products\"").await;
        assert_eq!((everything.rows.len(), everything.has_more), (250, false));
        let empty = run(&driver, "SELECT id, name FROM \"Products\" WHERE id = -1").await;
        assert!(empty.rows.is_empty());
        assert_eq!(empty.columns.len(), 2);
        let functions = run(
            &driver,
            "SELECT double_it(price) FROM \"Products\" WHERE id = 4",
        )
        .await;
        assert_eq!(functions.rows[0][0], json!(8));
        run(
            &driver,
            "INSERT INTO \"Products\" (id, name) VALUES (999, 'cql')",
        )
        .await;
        run(
            &driver,
            "UPDATE \"Products\" SET name = 'novo' WHERE id = 999",
        )
        .await;
        run(&driver, "DELETE FROM \"Products\" WHERE id = 999").await;
        assert!(!run(&driver, "DESCRIBE TABLES").await.rows.is_empty());
        let broken = driver.execute_query("SELECT * FROM nada", 10).await;
        println!("missing table: {}", broken.unwrap_err());
        run(&driver, "USE system").await;
        assert_eq!(run(&driver, "SELECT * FROM local").await.rows.len(), 1);

        let structure = driver.describe_table(keyspace, "Products").await.unwrap();
        assert!(structure.columns[0].is_primary);
        assert!(structure.indexes.iter().any(|index| index.is_primary));
        assert!(structure
            .indexes
            .iter()
            .any(|index| index.name == "by_name"));
        let ddl = driver.get_table_ddl(keyspace, "Products").await.unwrap();
        assert!(
            ddl.starts_with("CREATE TABLE lume_shop.\"Products\""),
            "{ddl}"
        );
        let view_ddl = driver.get_table_ddl(keyspace, "by_price").await.unwrap();
        assert!(
            view_ddl.starts_with("CREATE MATERIALIZED VIEW"),
            "{view_ddl}"
        );
        let diagram = driver.get_diagram(keyspace, "Products").await.unwrap();
        assert_eq!(diagram.tables.len(), 1);

        let counters = driver
            .fetch_table_rows(keyspace, "hits", None, None, 10, 0)
            .await
            .unwrap();
        assert_eq!(counters.rows[0][1], json!(1));
        let counter_edit = driver
            .apply_changes(
                keyspace,
                "hits",
                &[change(&[("page", "home")], "total", Some("9"))],
                &[],
            )
            .await;
        assert!(counter_edit.unwrap_err().to_string().contains("counter"));

        let mut read_only_params = params(&test_password().unwrap(), keyspace);
        read_only_params.is_read_only = true;
        let read_only = CassandraDriver::connect(&read_only_params).await.unwrap();
        assert!(read_only
            .execute_query("SELECT * FROM \"Products\"", 5)
            .await
            .is_ok());
        assert!(read_only
            .execute_query("TRUNCATE \"Products\"", 5)
            .await
            .is_err());
        assert!(read_only
            .apply_changes(keyspace, "Products", &[], &[insert(&[("id", "1000")])])
            .await
            .is_err());
        assert!(read_only
            .delete_rows(
                keyspace,
                "Products",
                &[RowKey {
                    key: pairs(&[("id", "1")])
                }]
            )
            .await
            .is_err());
    }
}
