use crate::drivers::common::unknown_column;
use crate::error::AppError;
use crate::models::{ColumnInfo, ObjectKind, Relation, SchemaObject};

pub type RelationRow = (String, String, String, String, String);

#[derive(Clone, Copy)]
pub enum RelationDirection {
    Outgoing,
    Incoming,
}

pub fn to_relations(rows: Vec<RelationRow>) -> Vec<Relation> {
    rows.into_iter()
        .map(
            |(name, from_table, from_column, to_table, to_column)| Relation {
                name,
                from_table,
                from_column,
                to_table,
                to_column,
            },
        )
        .collect()
}

fn object_kind(kind: &str, view_kinds: &[&str]) -> ObjectKind {
    let is_view = view_kinds.contains(&kind);

    match kind {
        "fn" => ObjectKind::Function,
        "tg" => ObjectKind::Trigger,
        _ if is_view => ObjectKind::View,
        _ => ObjectKind::Table,
    }
}

pub fn sort_objects(rows: Vec<(String, String)>, view_kinds: &[&str]) -> Vec<SchemaObject> {
    let mut objects: Vec<SchemaObject> = rows
        .into_iter()
        .map(|(name, kind)| SchemaObject {
            kind: object_kind(&kind, view_kinds),
            name,
        })
        .collect();

    objects.sort_by(|a, b| (a.kind as u8, &a.name).cmp(&(b.kind as u8, &b.name)));
    objects
}

pub fn find_column<'a>(columns: &'a [ColumnInfo], name: &str) -> Result<&'a ColumnInfo, AppError> {
    columns
        .iter()
        .find(|column| column.name == name)
        .ok_or_else(|| unknown_column(name))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(values: &[(&str, &str)]) -> Vec<(String, String)> {
        values
            .iter()
            .map(|(name, kind)| (name.to_string(), kind.to_string()))
            .collect()
    }

    #[test]
    fn sorts_tables_then_views_then_functions_then_triggers() {
        let objects = sort_objects(
            rows(&[
                ("uuid_nil", "fn"),
                ("users_view", "v"),
                ("users", "r"),
                ("accounts", "f"),
                ("audit_users", "tg"),
            ]),
            &["v", "m"],
        );
        let names: Vec<&str> = objects.iter().map(|object| object.name.as_str()).collect();
        let kinds: Vec<ObjectKind> = objects.iter().map(|object| object.kind).collect();

        assert_eq!(
            names,
            ["accounts", "users", "users_view", "uuid_nil", "audit_users"]
        );
        assert_eq!(
            kinds,
            [
                ObjectKind::Table,
                ObjectKind::Table,
                ObjectKind::View,
                ObjectKind::Function,
                ObjectKind::Trigger
            ]
        );
    }

    #[test]
    fn rejects_unknown_columns() {
        assert!(matches!(
            find_column(&[], "nope"),
            Err(AppError::InvalidInput(_))
        ));
    }
}
