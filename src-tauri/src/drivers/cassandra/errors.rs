use scylla::errors::{ExecutionError, PrepareError, RequestAttemptError};

use crate::error::AppError;

pub fn query_error(error: ExecutionError) -> AppError {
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

pub fn prepare_error(error: PrepareError) -> AppError {
    match error {
        PrepareError::AllAttemptsFailed {
            first_attempt: RequestAttemptError::DbError(_, message),
        } => AppError::Query(message),
        other => AppError::Query(other.to_string()),
    }
}

pub fn display_error(error: impl std::fmt::Display) -> AppError {
    AppError::Query(error.to_string())
}

pub fn connection_error(detail: String) -> AppError {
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

    let is_refused_login = is_rejected_login || is_missing_login;

    if is_refused_login {
        return AppError::Connection("usuário ou senha recusados pelo Cassandra.".to_string());
    }

    if is_untrusted_certificate {
        return AppError::Connection("o certificado TLS do servidor não é confiável.".to_string());
    }

    AppError::Connection(detail)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explains_tls_failures() {
        let message = |detail: &str| connection_error(detail.to_string()).to_string();

        assert!(message("fatal alert: CertificateRequired").contains("exige um certificado"));
        assert!(message("fatal alert: UnknownCA").contains("recusou o certificado"));
        assert!(message("InvalidContentType").contains("não usa TLS"));
    }
}
