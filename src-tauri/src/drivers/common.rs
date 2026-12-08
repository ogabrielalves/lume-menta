use std::time::Instant;

use crate::error::AppError;
use crate::models::KeyValue;

#[derive(Clone, Copy)]
pub struct Quote(pub char);

impl Quote {
    pub fn identifier(self, name: &str) -> String {
        let mark = self.0;
        let escaped = name.replace(mark, &format!("{mark}{mark}"));

        format!("{mark}{escaped}{mark}")
    }

    pub fn qualified(self, schema: &str, table: &str) -> String {
        format!("{}.{}", self.identifier(schema), self.identifier(table))
    }
}

pub fn parse_list_values(value: &str) -> Result<Vec<String>, AppError> {
    let values: Vec<String> = value
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
        .collect();
    let has_values = !values.is_empty();

    if !has_values {
        return Err(AppError::InvalidInput(
            "Informe ao menos um valor, separado por vírgula.".to_string(),
        ));
    }

    Ok(values)
}

pub fn key_columns(key: &[KeyValue]) -> Vec<&str> {
    key.iter().map(|key| key.column.as_str()).collect()
}

pub fn is_full_key(mut primary: Vec<&str>, informed: &[&str]) -> bool {
    let mut informed = informed.to_vec();
    primary.sort_unstable();
    informed.sort_unstable();
    let has_primary_key = !primary.is_empty();

    has_primary_key && primary == informed
}

pub fn unknown_column(name: &str) -> AppError {
    AppError::InvalidInput(format!("Coluna {name} não existe."))
}

pub fn table_not_found(schema: &str, table: &str) -> AppError {
    AppError::InvalidInput(format!("Tabela {schema}.{table} não encontrada."))
}

pub fn elapsed_ms(start: Instant) -> u64 {
    start.elapsed().as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_identifiers_and_escapes_the_quote() {
        assert_eq!(Quote('"').identifier("users"), "\"users\"");
        assert_eq!(Quote('"').identifier("we\"ird"), "\"we\"\"ird\"");
        assert_eq!(Quote('`').identifier("we`ird"), "`we``ird`");
        assert_eq!(Quote('`').qualified("shop", "users"), "`shop`.`users`");
    }

    #[test]
    fn splits_list_values_and_rejects_empty_lists() {
        assert_eq!(
            parse_list_values(" 1, 2 ,,3 ").unwrap(),
            ["1", "2", "3"].map(String::from)
        );
        assert!(matches!(
            parse_list_values(" , "),
            Err(AppError::InvalidInput(_))
        ));
    }

    #[test]
    fn accepts_only_the_whole_primary_key_in_any_order() {
        assert!(is_full_key(vec!["id", "tenant"], &["tenant", "id"]));
        assert!(!is_full_key(vec!["id", "tenant"], &["id"]));
        assert!(!is_full_key(Vec::new(), &[]));
    }
}
