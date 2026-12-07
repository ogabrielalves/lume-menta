use crate::error::AppError;
use crate::models::{
    Diagram, QueryResult, RowChange, RowInsert, RowKey, SchemaObject, TableFilter, TableSort,
    TableStructure,
};
use crate::state::AppState;

pub const MAX_ROW_LIMIT: u32 = 100_000;
pub const MAX_CHANGES_PER_BATCH: usize = 500;

pub fn effective_limit(requested: u32) -> u32 {
    requested.clamp(1, MAX_ROW_LIMIT)
}

fn ensure_table_name(table: &str) -> Result<(), AppError> {
    let has_table = !table.trim().is_empty();

    if has_table {
        return Ok(());
    }

    Err(AppError::InvalidInput(
        "Informe o nome da tabela.".to_string(),
    ))
}

fn validate_changes(changes: &[RowChange], inserts: &[RowInsert]) -> Result<(), AppError> {
    let total = changes.len() + inserts.len();
    let has_changes = total > 0;

    if !has_changes {
        return Err(AppError::InvalidInput(
            "Nenhuma alteração para aplicar.".to_string(),
        ));
    }

    let is_too_large = total > MAX_CHANGES_PER_BATCH;

    if is_too_large {
        return Err(AppError::InvalidInput(format!(
            "Aplique no máximo {MAX_CHANGES_PER_BATCH} alterações por vez."
        )));
    }

    let has_row_without_key = changes.iter().any(|change| change.key.is_empty());

    if has_row_without_key {
        return Err(AppError::InvalidInput(
            "Esta tabela não tem chave primária, então não é possível editar suas linhas."
                .to_string(),
        ));
    }

    Ok(())
}

fn validate_deletions(rows: &[RowKey]) -> Result<(), AppError> {
    let has_rows = !rows.is_empty();

    if !has_rows {
        return Err(AppError::InvalidInput(
            "Nenhuma linha para excluir.".to_string(),
        ));
    }

    let is_too_large = rows.len() > MAX_CHANGES_PER_BATCH;

    if is_too_large {
        return Err(AppError::InvalidInput(format!(
            "Exclua no máximo {MAX_CHANGES_PER_BATCH} linhas por vez."
        )));
    }

    let has_row_without_key = rows.iter().any(|row| row.key.is_empty());

    if has_row_without_key {
        return Err(AppError::InvalidInput(
            "Esta tabela não tem chave primária, então não é possível excluir suas linhas."
                .to_string(),
        ));
    }

    Ok(())
}

pub async fn list_objects(
    state: &AppState,
    session_id: &str,
    schema: &str,
) -> Result<Vec<SchemaObject>, AppError> {
    let driver = state.driver(session_id).await?;

    driver.list_objects(schema).await
}

#[allow(clippy::too_many_arguments)]
pub async fn fetch_table_rows(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
    filter: Option<TableFilter>,
    sort: Option<TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    ensure_table_name(table)?;
    let driver = state.driver(session_id).await?;

    driver
        .fetch_table_rows(
            schema,
            table,
            filter.as_ref(),
            sort.as_ref(),
            effective_limit(limit),
            offset,
        )
        .await
}

pub async fn describe_table(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
) -> Result<TableStructure, AppError> {
    ensure_table_name(table)?;
    let driver = state.driver(session_id).await?;

    driver.describe_table(schema, table).await
}

pub async fn get_table_ddl(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
) -> Result<String, AppError> {
    ensure_table_name(table)?;
    let driver = state.driver(session_id).await?;

    driver.get_table_ddl(schema, table).await
}

pub async fn get_diagram(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
) -> Result<Diagram, AppError> {
    ensure_table_name(table)?;
    let driver = state.driver(session_id).await?;

    driver.get_diagram(schema, table).await
}

pub async fn apply_table_changes(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
    changes: Vec<RowChange>,
    inserts: Vec<RowInsert>,
) -> Result<u64, AppError> {
    ensure_table_name(table)?;
    validate_changes(&changes, &inserts)?;
    let driver = state.driver(session_id).await?;

    driver
        .apply_changes(schema, table, &changes, &inserts)
        .await
}

pub async fn count_table_rows(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
    filter: Option<TableFilter>,
) -> Result<u64, AppError> {
    ensure_table_name(table)?;
    let driver = state.driver(session_id).await?;

    driver.count_rows(schema, table, filter.as_ref()).await
}

pub async fn delete_table_rows(
    state: &AppState,
    session_id: &str,
    schema: &str,
    table: &str,
    rows: Vec<RowKey>,
) -> Result<u64, AppError> {
    ensure_table_name(table)?;
    validate_deletions(&rows)?;
    let driver = state.driver(session_id).await?;

    driver.delete_rows(schema, table, &rows).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_limit_to_valid_range() {
        assert_eq!(effective_limit(0), 1);
        assert_eq!(effective_limit(1000), 1000);
        assert_eq!(effective_limit(5_000_000), MAX_ROW_LIMIT);
    }

    fn change(key_columns: &[&str]) -> RowChange {
        RowChange {
            key: key_columns
                .iter()
                .map(|column| crate::models::KeyValue {
                    column: column.to_string(),
                    value: "1".to_string(),
                })
                .collect(),
            column: "name".to_string(),
            value: Some("x".to_string()),
        }
    }

    #[test]
    fn rejects_invalid_deletions() {
        assert!(validate_deletions(&[]).is_err());
        assert!(validate_deletions(&[RowKey { key: vec![] }]).is_err());
    }

    #[test]
    fn accepts_valid_deletions() {
        let row = RowKey {
            key: change(&["id"]).key,
        };

        assert!(validate_deletions(&[row]).is_ok());
    }

    #[test]
    fn rejects_empty_change_list() {
        assert!(validate_changes(&[], &[]).is_err());
    }

    #[test]
    fn rejects_changes_without_primary_key() {
        assert!(validate_changes(&[change(&[])], &[]).is_err());
    }

    #[test]
    fn rejects_oversized_batch() {
        let batch: Vec<RowChange> = (0..=MAX_CHANGES_PER_BATCH)
            .map(|_| change(&["id"]))
            .collect();

        assert!(validate_changes(&batch, &[]).is_err());
    }

    #[test]
    fn accepts_valid_changes() {
        assert!(validate_changes(&[change(&["id"])], &[]).is_ok());
    }

    #[test]
    fn accepts_inserts_without_updates() {
        let insert = RowInsert { values: vec![] };

        assert!(validate_changes(&[], &[insert]).is_ok());
    }

    #[test]
    fn rejects_blank_table_name() {
        assert!(ensure_table_name("  ").is_err());
        assert!(ensure_table_name("users").is_ok());
    }
}
