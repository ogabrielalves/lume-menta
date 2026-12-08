use crate::drivers::common::{is_full_key, key_columns};
use crate::error::AppError;
use crate::models::{ColumnInfo, KeyValue};

fn is_text_type(type_name: &str, text_prefixes: &[&str]) -> bool {
    let lowered = type_name.to_ascii_lowercase();

    text_prefixes
        .iter()
        .any(|prefix| lowered.starts_with(prefix))
}

pub fn normalize_value(
    value: Option<&str>,
    column: &ColumnInfo,
    text_prefixes: &[&str],
) -> Option<String> {
    let text = value?;
    let is_empty = text.is_empty();
    let is_text = is_text_type(&column.type_name, text_prefixes);
    let should_become_null = is_empty && column.is_nullable && !is_text;

    if should_become_null {
        return None;
    }

    Some(text.to_string())
}

pub fn ensure_known_key(columns: &[ColumnInfo], key: &[KeyValue]) -> Result<(), AppError> {
    let has_unknown_key = key
        .iter()
        .any(|key| !columns.iter().any(|column| column.name == key.column));

    if has_unknown_key {
        return Err(AppError::InvalidInput(
            "Chave primária inválida para esta tabela.".to_string(),
        ));
    }

    Ok(())
}

pub fn ensure_full_primary_key(columns: &[ColumnInfo], key: &[KeyValue]) -> Result<(), AppError> {
    let primary_columns: Vec<&str> = columns
        .iter()
        .filter(|column| column.is_primary)
        .map(|column| column.name.as_str())
        .collect();
    let is_primary_key = is_full_key(primary_columns, &key_columns(key));

    if !is_primary_key {
        return Err(AppError::InvalidInput(
            "A exclusão exige a chave primária completa da tabela.".to_string(),
        ));
    }

    Ok(())
}

pub fn ensure_row_updated(rows_affected: u64, key: &[KeyValue]) -> Result<(), AppError> {
    let was_single_row = rows_affected == 1;

    if was_single_row {
        return Ok(());
    }

    Err(AppError::InvalidInput(format!(
        "A linha com {} = {} não foi encontrada. Recarregue os dados e tente de novo.",
        key.first().map_or("chave", |key| key.column.as_str()),
        key.first().map_or("", |key| key.value.as_str())
    )))
}

pub fn ensure_row_deleted(rows_affected: u64) -> Result<(), AppError> {
    let was_single_row = rows_affected == 1;

    if was_single_row {
        return Ok(());
    }

    Err(AppError::InvalidInput(
        "Uma das linhas não foi encontrada. Recarregue os dados e tente de novo.".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(columns: &[&str]) -> Vec<KeyValue> {
        columns
            .iter()
            .map(|column| KeyValue {
                column: column.to_string(),
                value: "1".to_string(),
            })
            .collect()
    }

    fn column(name: &str, is_primary: bool) -> ColumnInfo {
        ColumnInfo {
            name: name.to_string(),
            type_name: "integer".to_string(),
            is_nullable: !is_primary,
            default_value: None,
            comment: None,
            is_primary,
        }
    }

    #[test]
    fn rejects_keys_outside_the_table() {
        let columns = [column("id", true), column("name", false)];

        assert!(ensure_known_key(&columns, &key(&["id"])).is_ok());
        assert!(ensure_known_key(&columns, &key(&["nope"])).is_err());
    }

    #[test]
    fn deletes_only_by_the_whole_primary_key() {
        let columns = [
            column("id", true),
            column("tenant", true),
            column("name", false),
        ];

        assert!(ensure_full_primary_key(&columns, &key(&["tenant", "id"])).is_ok());
        assert!(ensure_full_primary_key(&columns, &key(&["id"])).is_err());
        assert!(ensure_full_primary_key(&[column("name", false)], &[]).is_err());
    }

    #[test]
    fn requires_exactly_one_affected_row() {
        assert!(ensure_row_updated(1, &key(&["id"])).is_ok());
        assert!(ensure_row_updated(0, &key(&["id"]))
            .unwrap_err()
            .to_string()
            .contains("id = 1"));
        assert!(ensure_row_deleted(2).is_err());
    }
}
