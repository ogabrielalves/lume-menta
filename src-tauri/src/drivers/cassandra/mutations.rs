use scylla::{client::session::Session, statement::prepared::PreparedStatement, value::CqlValue};

use super::errors::query_error;
use super::metadata::{find_column, load_columns, ColumnMeta};
use super::results::{bind_values, prepare, was_applied};
use super::QUOTE;
use crate::drivers::common::{is_full_key, key_columns};
use crate::error::AppError;
use crate::models::{RowChange, RowInsert, RowKey};

const COUNTER_TYPE: &str = "counter";

struct PendingStatement {
    prepared: PreparedStatement,
    values: Vec<Option<CqlValue>>,
    failure: &'static str,
}

pub async fn apply_changes(
    session: &Session,
    keyspace: &str,
    table: &str,
    changes: &[RowChange],
    inserts: &[RowInsert],
) -> Result<u64, AppError> {
    let columns = load_columns(session, keyspace, table).await?;
    ensure_not_counter_table(&columns)?;
    let mut statements = Vec::with_capacity(changes.len() + inserts.len());

    for change in changes {
        statements.push(update_statement(session, keyspace, table, &columns, change).await?);
    }

    for insert in inserts {
        statements.push(insert_statement(session, keyspace, table, &columns, insert).await?);
    }

    run_pending(session, statements).await
}

pub async fn delete_rows(
    session: &Session,
    keyspace: &str,
    table: &str,
    rows: &[RowKey],
) -> Result<u64, AppError> {
    let columns = load_columns(session, keyspace, table).await?;
    let mut statements = Vec::with_capacity(rows.len());

    for row in rows {
        statements.push(delete_statement(session, keyspace, table, &columns, row).await?);
    }

    run_pending(session, statements).await
}

async fn update_statement(
    session: &Session,
    keyspace: &str,
    table: &str,
    columns: &[ColumnMeta],
    change: &RowChange,
) -> Result<PendingStatement, AppError> {
    find_column(columns, &change.column)?;
    let key_columns = key_columns(&change.key);
    ensure_full_primary_key(columns, &key_columns)?;

    let mut texts = vec![change.value.as_deref()];
    texts.extend(change.key.iter().map(|key| Some(key.value.as_str())));
    let cql = build_update_cql(keyspace, table, &change.column, &key_columns);
    let failure = "A linha não foi encontrada. Recarregue os dados e tente de novo.";

    pending(session, cql, &texts, failure).await
}

async fn insert_statement(
    session: &Session,
    keyspace: &str,
    table: &str,
    columns: &[ColumnMeta],
    insert: &RowInsert,
) -> Result<PendingStatement, AppError> {
    for value in &insert.values {
        find_column(columns, &value.column)?;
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

    let texts: Vec<Option<&str>> = filled.iter().map(|value| value.value.as_deref()).collect();
    let cql = build_insert_cql(keyspace, table, &names);
    let failure = "Já existe uma linha com essa chave primária.";

    pending(session, cql, &texts, failure).await
}

async fn delete_statement(
    session: &Session,
    keyspace: &str,
    table: &str,
    columns: &[ColumnMeta],
    row: &RowKey,
) -> Result<PendingStatement, AppError> {
    let key_columns = key_columns(&row.key);
    ensure_full_primary_key(columns, &key_columns)?;

    let texts: Vec<Option<&str>> = row.key.iter().map(|key| Some(key.value.as_str())).collect();
    let cql = build_delete_cql(keyspace, table, &key_columns);
    let failure = "Uma das linhas não foi encontrada. Recarregue os dados e tente de novo.";

    pending(session, cql, &texts, failure).await
}

async fn pending(
    session: &Session,
    cql: String,
    texts: &[Option<&str>],
    failure: &'static str,
) -> Result<PendingStatement, AppError> {
    let prepared = prepare(session, cql).await?;
    let values = bind_values(&prepared, texts)?;

    Ok(PendingStatement {
        prepared,
        values,
        failure,
    })
}

async fn run_pending(
    session: &Session,
    statements: Vec<PendingStatement>,
) -> Result<u64, AppError> {
    let mut applied_count = 0;

    for statement in statements {
        let outcome = execute_pending(session, &statement).await;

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

async fn execute_pending(session: &Session, statement: &PendingStatement) -> Result<(), AppError> {
    let result = session
        .execute_unpaged(&statement.prepared, &statement.values)
        .await
        .map_err(query_error)?;
    let is_applied = was_applied(result)?;

    if !is_applied {
        return Err(AppError::InvalidInput(statement.failure.to_string()));
    }

    Ok(())
}

fn ensure_not_counter_table(columns: &[ColumnMeta]) -> Result<(), AppError> {
    let is_counter_table = columns
        .iter()
        .any(|column| column.type_name == COUNTER_TYPE);

    if is_counter_table {
        return Err(AppError::InvalidInput(
            "Tabelas com counter só aceitam incrementos. Use o editor de consultas.".to_string(),
        ));
    }

    Ok(())
}

fn ensure_full_primary_key(columns: &[ColumnMeta], key_columns: &[&str]) -> Result<(), AppError> {
    let primary: Vec<&str> = columns
        .iter()
        .filter(|column| column.is_primary())
        .map(|column| column.name.as_str())
        .collect();
    let is_full = is_full_key(primary, key_columns);

    if is_full {
        return Ok(());
    }

    Err(AppError::InvalidInput(
        "A operação exige a chave primária completa da tabela.".to_string(),
    ))
}

fn key_conditions(key_columns: &[&str]) -> String {
    key_columns
        .iter()
        .map(|column| format!("{} = ?", QUOTE.identifier(column)))
        .collect::<Vec<_>>()
        .join(" AND ")
}

fn build_update_cql(keyspace: &str, table: &str, column: &str, key_columns: &[&str]) -> String {
    format!(
        "UPDATE {} SET {} = ? WHERE {} IF EXISTS",
        QUOTE.qualified(keyspace, table),
        QUOTE.identifier(column),
        key_conditions(key_columns)
    )
}

fn build_delete_cql(keyspace: &str, table: &str, key_columns: &[&str]) -> String {
    format!(
        "DELETE FROM {} WHERE {} IF EXISTS",
        QUOTE.qualified(keyspace, table),
        key_conditions(key_columns)
    )
}

fn build_insert_cql(keyspace: &str, table: &str, columns: &[&str]) -> String {
    let names = columns
        .iter()
        .map(|column| QUOTE.identifier(column))
        .collect::<Vec<_>>()
        .join(", ");
    let placeholders = vec!["?"; columns.len()].join(", ");

    format!(
        "INSERT INTO {} ({names}) VALUES ({placeholders}) IF NOT EXISTS",
        QUOTE.qualified(keyspace, table)
    )
}

#[cfg(test)]
mod tests {
    use super::super::metadata::{column, CLUSTERING_KEY, PARTITION_KEY};
    use super::*;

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
    fn requires_the_whole_primary_key() {
        let columns = [
            column("tenant", PARTITION_KEY, 0),
            column("day", PARTITION_KEY, 1),
            column("at", CLUSTERING_KEY, 0),
            column("note", "regular", -1),
        ];

        assert!(ensure_full_primary_key(&columns, &["at", "day", "tenant"]).is_ok());
        assert!(ensure_full_primary_key(&columns, &["tenant", "day"]).is_err());
    }

    #[test]
    fn refuses_to_edit_counter_tables() {
        let mut total = column("total", "regular", -1);
        total.type_name = COUNTER_TYPE.to_string();

        assert!(ensure_not_counter_table(&[total]).is_err());
        assert!(ensure_not_counter_table(&[column("id", PARTITION_KEY, 0)]).is_ok());
    }
}
