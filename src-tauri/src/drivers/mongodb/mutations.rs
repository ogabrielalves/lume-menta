use mongodb::bson::{doc, Document};
use mongodb::Database;

use super::values::{coerce_edit_value, parse_id, ID_FIELD};
use crate::error::AppError;
use crate::models::{KeyValue, RowChange, RowInsert, RowKey};

pub fn ensure_writable(is_read_only: bool) -> Result<(), AppError> {
    if is_read_only {
        return Err(AppError::InvalidInput(
            "Esta conexão é somente leitura.".to_string(),
        ));
    }

    Ok(())
}

fn build_key_filter(key: &[KeyValue]) -> Result<Document, AppError> {
    let is_id_only = key.len() == 1 && key[0].column == ID_FIELD;

    if !is_id_only {
        return Err(AppError::InvalidInput(
            "No MongoDB, o documento é identificado pelo campo _id.".to_string(),
        ));
    }

    Ok(doc! { ID_FIELD: parse_id(&key[0].value) })
}

pub async fn apply_changes(
    database: &Database,
    table: &str,
    changes: &[RowChange],
    inserts: &[RowInsert],
) -> Result<u64, AppError> {
    let collection = database.collection::<Document>(table);

    for change in changes {
        let filter = build_key_filter(&change.key)?;
        let value = coerce_edit_value(&change.column, change.value.as_deref());
        let update = doc! { "$set": { change.column.as_str(): value } };
        let done = collection.update_one(filter, update).await?;
        let was_found = done.matched_count == 1;

        if !was_found {
            return Err(AppError::InvalidInput(
                "O documento não foi encontrado. Recarregue os dados e tente de novo.".to_string(),
            ));
        }
    }

    for insert in inserts {
        let mut document = Document::new();

        for value in &insert.values {
            let is_empty = value.value.as_deref().is_none_or(str::is_empty);
            let should_skip = is_empty && value.column != ID_FIELD;

            if should_skip {
                continue;
            }

            document.insert(
                value.column.clone(),
                coerce_edit_value(&value.column, value.value.as_deref()),
            );
        }

        collection.insert_one(document).await?;
    }

    Ok((changes.len() + inserts.len()) as u64)
}

pub async fn delete_rows(
    database: &Database,
    table: &str,
    rows: &[RowKey],
) -> Result<u64, AppError> {
    let collection = database.collection::<Document>(table);

    for row in rows {
        let filter = build_key_filter(&row.key)?;
        let done = collection.delete_one(filter).await?;
        let was_found = done.deleted_count == 1;

        if !was_found {
            return Err(AppError::InvalidInput(
                "Um dos documentos não foi encontrado. Recarregue os dados e tente de novo."
                    .to_string(),
            ));
        }
    }

    Ok(rows.len() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn key_filter_requires_the_id_field() {
        let key = vec![KeyValue {
            column: "name".to_string(),
            value: "x".to_string(),
        }];

        assert!(build_key_filter(&key).is_err());
    }

    #[test]
    fn read_only_connections_reject_writes() {
        assert!(ensure_writable(true).is_err());
        assert!(ensure_writable(false).is_ok());
    }
}
