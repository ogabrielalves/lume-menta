use sqlx::{MySqlConnection, MySqlPool};

use super::metadata::load_columns;
use super::QUOTE;
use crate::drivers::common::key_columns;
use crate::drivers::relational::mutations::{
    ensure_full_primary_key, ensure_known_key, ensure_row_deleted, ensure_row_updated,
    normalize_value,
};
use crate::drivers::relational::schema::find_column;
use crate::error::AppError;
use crate::models::{ColumnInfo, RowChange, RowInsert, RowKey};

const TEXT_TYPE_PREFIXES: [&str; 14] = [
    "varchar",
    "char",
    "text",
    "tinytext",
    "mediumtext",
    "longtext",
    "enum",
    "set",
    "binary",
    "varbinary",
    "blob",
    "tinyblob",
    "mediumblob",
    "longblob",
];

pub async fn apply_changes(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
    changes: &[RowChange],
    inserts: &[RowInsert],
) -> Result<u64, AppError> {
    let columns = load_columns(pool, schema, table).await?;
    let mut transaction = pool.begin().await?;

    for change in changes {
        update_row(&mut transaction, schema, table, &columns, change).await?;
    }

    for insert in inserts {
        insert_row(&mut transaction, schema, table, &columns, insert).await?;
    }

    transaction.commit().await?;

    Ok((changes.len() + inserts.len()) as u64)
}

pub async fn delete_rows(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
    rows: &[RowKey],
) -> Result<u64, AppError> {
    let columns = load_columns(pool, schema, table).await?;
    let mut transaction = pool.begin().await?;

    for row in rows {
        delete_row(&mut transaction, schema, table, &columns, row).await?;
    }

    transaction.commit().await?;

    Ok(rows.len() as u64)
}

async fn update_row(
    connection: &mut MySqlConnection,
    schema: &str,
    table: &str,
    columns: &[ColumnInfo],
    change: &RowChange,
) -> Result<(), AppError> {
    let target = find_column(columns, &change.column)?;
    ensure_known_key(columns, &change.key)?;

    let sql = build_update_sql(schema, table, target, &key_columns(&change.key));
    let value = normalize_value(change.value.as_deref(), target, &TEXT_TYPE_PREFIXES);
    let query = change
        .key
        .iter()
        .fold(sqlx::query(&sql).bind(value), |query, key| {
            query.bind(key.value.as_str())
        });
    let done = query.execute(connection).await?;

    ensure_row_updated(done.rows_affected(), &change.key)
}

async fn insert_row(
    connection: &mut MySqlConnection,
    schema: &str,
    table: &str,
    columns: &[ColumnInfo],
    insert: &RowInsert,
) -> Result<(), AppError> {
    let targets = insert
        .values
        .iter()
        .map(|value| find_column(columns, &value.column))
        .collect::<Result<Vec<_>, _>>()?;
    let sql = build_insert_sql(schema, table, &targets);
    let query =
        insert
            .values
            .iter()
            .zip(&targets)
            .fold(sqlx::query(&sql), |query, (value, target)| {
                query.bind(normalize_value(
                    value.value.as_deref(),
                    target,
                    &TEXT_TYPE_PREFIXES,
                ))
            });

    query.execute(connection).await?;

    Ok(())
}

async fn delete_row(
    connection: &mut MySqlConnection,
    schema: &str,
    table: &str,
    columns: &[ColumnInfo],
    row: &RowKey,
) -> Result<(), AppError> {
    ensure_full_primary_key(columns, &row.key)?;

    let sql = build_delete_sql(schema, table, &key_columns(&row.key));
    let query = row.key.iter().fold(sqlx::query(&sql), |query, key| {
        query.bind(key.value.as_str())
    });
    let done = query.execute(connection).await?;

    ensure_row_deleted(done.rows_affected())
}

fn key_conditions(key_columns: &[&str]) -> String {
    key_columns
        .iter()
        .map(|column| format!("{} = ?", QUOTE.identifier(column)))
        .collect::<Vec<_>>()
        .join(" AND ")
}

fn build_update_sql(
    schema: &str,
    table: &str,
    target: &ColumnInfo,
    key_columns: &[&str],
) -> String {
    format!(
        "UPDATE {} SET {} = ? WHERE {}",
        QUOTE.qualified(schema, table),
        QUOTE.identifier(&target.name),
        key_conditions(key_columns)
    )
}

fn build_insert_sql(schema: &str, table: &str, targets: &[&ColumnInfo]) -> String {
    let names = targets
        .iter()
        .map(|column| QUOTE.identifier(&column.name))
        .collect::<Vec<_>>()
        .join(", ");
    let placeholders = vec!["?"; targets.len()].join(", ");

    format!(
        "INSERT INTO {} ({}) VALUES ({})",
        QUOTE.qualified(schema, table),
        names,
        placeholders
    )
}

fn build_delete_sql(schema: &str, table: &str, key_columns: &[&str]) -> String {
    format!(
        "DELETE FROM {} WHERE {}",
        QUOTE.qualified(schema, table),
        key_conditions(key_columns)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn column(name: &str, type_name: &str, is_nullable: bool) -> ColumnInfo {
        ColumnInfo {
            name: name.to_string(),
            type_name: type_name.to_string(),
            is_nullable,
            default_value: None,
            comment: None,
            is_primary: false,
        }
    }

    fn normalize(value: Option<&str>, column: &ColumnInfo) -> Option<String> {
        normalize_value(value, column, &TEXT_TYPE_PREFIXES)
    }

    #[test]
    fn turns_empty_text_into_null_only_for_nullable_non_text_columns() {
        assert_eq!(normalize(Some(""), &column("age", "int", true)), None);
        assert_eq!(
            normalize(Some(""), &column("name", "varchar(80)", true)),
            Some(String::new())
        );
        assert_eq!(
            normalize(Some(""), &column("age", "int", false)),
            Some(String::new())
        );
    }

    #[test]
    fn builds_update_and_delete_with_positional_placeholders() {
        let target = column("name", "varchar(80)", true);

        assert_eq!(
            build_update_sql("shop", "users", &target, &["id", "tenant"]),
            "UPDATE `shop`.`users` SET `name` = ? WHERE `id` = ? AND `tenant` = ?"
        );
        assert_eq!(
            build_delete_sql("shop", "users", &["id"]),
            "DELETE FROM `shop`.`users` WHERE `id` = ?"
        );
    }

    #[test]
    fn builds_insert_with_explicit_columns() {
        let id = column("id", "int4", false);
        let name = column("name", "text", true);

        assert_eq!(
            build_insert_sql("app", "users", &[&id, &name]),
            "INSERT INTO `app`.`users` (`id`, `name`) VALUES (?, ?)"
        );
    }

    #[test]
    fn builds_insert_with_only_defaults() {
        assert_eq!(
            build_insert_sql("app", "users", &[]),
            "INSERT INTO `app`.`users` () VALUES ()"
        );
    }
}
