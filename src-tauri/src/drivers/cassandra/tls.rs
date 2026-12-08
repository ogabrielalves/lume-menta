use std::sync::Arc;

use rustls::{
    client::{
        danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier},
        WebPkiServerVerifier,
    },
    crypto::{aws_lc_rs, CryptoProvider},
    pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer, ServerName, UnixTime},
    CertificateError, ClientConfig, DigitallySignedStruct, RootCertStore, SignatureScheme,
};

use crate::error::AppError;
use crate::models::CassandraSettings;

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

pub fn tls_config(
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

#[cfg(test)]
mod tests {
    use super::*;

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
}
