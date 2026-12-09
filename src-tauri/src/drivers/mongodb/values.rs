use std::time::Instant;

use mongodb::bson::{oid::ObjectId, Bson, Document};
use serde_json::Value;

use crate::drivers::common::elapsed_ms;
use crate::models::{Column, QueryResult};

pub const ID_FIELD: &str = "_id";

pub fn type_label(value: &Bson) -> &'static str {
    match value {
        Bson::ObjectId(_) => "objectId",
        Bson::String(_) => "string",
        Bson::Int32(_) => "int",
        Bson::Int64(_) => "long",
        Bson::Double(_) => "double",
        Bson::Boolean(_) => "bool",
        Bson::DateTime(_) => "date",
        Bson::Document(_) => "object",
        Bson::Array(_) => "array",
        Bson::Null => "null",
        Bson::Decimal128(_) => "decimal",
        Bson::Binary(_) => "binary",
        _ => "other",
    }
}

pub fn bson_to_value(value: &Bson) -> Value {
    match value {
        Bson::ObjectId(id) => Value::String(id.to_hex()),
        Bson::DateTime(date) => date
            .try_to_rfc3339_string()
            .map_or(Value::Null, Value::String),
        Bson::Decimal128(number) => Value::String(number.to_string()),
        Bson::Document(document) => Value::Object(
            document
                .iter()
                .map(|(key, item)| (key.clone(), bson_to_value(item)))
                .collect(),
        ),
        Bson::Array(items) => Value::Array(items.iter().map(bson_to_value).collect()),
        other => other.clone().into_relaxed_extjson(),
    }
}

pub fn collect_fields(documents: &[Document]) -> Vec<(String, String)> {
    let mut fields: Vec<(String, String)> = vec![(ID_FIELD.to_string(), "objectId".to_string())];

    for document in documents {
        for (key, value) in document {
            let position = fields.iter().position(|(name, _)| name == key);
            let label = type_label(value);

            match position {
                None => fields.push((key.clone(), label.to_string())),
                Some(index) => {
                    let has_unknown_type = fields[index].1 == "null" && label != "null";

                    if has_unknown_type {
                        fields[index].1 = label.to_string();
                    }
                }
            }
        }
    }

    fields
}

pub fn documents_to_result(documents: &[Document], has_more: bool, start: Instant) -> QueryResult {
    let fields = collect_fields(documents);
    let should_hide_id = documents
        .iter()
        .all(|document| !document.contains_key(ID_FIELD));
    let visible: Vec<&(String, String)> = fields
        .iter()
        .filter(|(name, _)| !(should_hide_id && name == ID_FIELD))
        .collect();

    let columns = visible
        .iter()
        .map(|(name, type_name)| Column {
            name: name.clone(),
            type_name: type_name.clone(),
        })
        .collect();

    let rows = documents
        .iter()
        .map(|document| {
            visible
                .iter()
                .map(|(name, _)| document.get(name).map_or(Value::Null, bson_to_value))
                .collect()
        })
        .collect();

    QueryResult {
        columns,
        rows,
        affected_rows: 0,
        elapsed_ms: elapsed_ms(start),
        has_more,
    }
}

pub fn parse_id(text: &str) -> Bson {
    if let Ok(id) = ObjectId::parse_str(text) {
        return Bson::ObjectId(id);
    }

    if let Ok(number) = text.parse::<i64>() {
        return Bson::Int64(number);
    }

    Bson::String(text.to_string())
}

fn coerce_scalar(text: &str) -> Bson {
    match text {
        "true" => return Bson::Boolean(true),
        "false" => return Bson::Boolean(false),
        "null" => return Bson::Null,
        _ => {}
    }

    if let Ok(number) = text.parse::<i64>() {
        return Bson::Int64(number);
    }

    if let Ok(number) = text.parse::<f64>() {
        return Bson::Double(number);
    }

    Bson::String(text.to_string())
}

pub fn coerce_for_field(field: &str, text: &str) -> Bson {
    if field == ID_FIELD {
        return parse_id(text);
    }

    coerce_scalar(text)
}

pub fn coerce_edit_value(field: &str, text: Option<&str>) -> Bson {
    let Some(text) = text else {
        return Bson::Null;
    };

    if field == ID_FIELD {
        return parse_id(text);
    }

    let structured: Option<Value> = serde_json::from_str(text).ok();

    match structured {
        Some(value) if !value.is_string() => Bson::try_from(value).unwrap_or(Bson::Null),
        _ => Bson::String(text.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use mongodb::bson::doc;

    use super::*;

    #[test]
    fn reads_object_ids_and_numbers_from_text() {
        assert!(matches!(
            parse_id("507f1f77bcf86cd799439011"),
            Bson::ObjectId(_)
        ));
        assert_eq!(parse_id("42"), Bson::Int64(42));
        assert_eq!(parse_id("abc"), Bson::String("abc".to_string()));
    }

    #[test]
    fn edit_values_keep_text_and_parse_json() {
        assert!(matches!(
            coerce_edit_value("age", Some("30")),
            Bson::Int32(30) | Bson::Int64(30)
        ));
        assert_eq!(
            coerce_edit_value("name", Some("Ana")),
            Bson::String("Ana".to_string())
        );
        assert_eq!(coerce_edit_value("name", None), Bson::Null);
    }

    #[test]
    fn flattens_documents_into_columns_with_id_first() {
        let documents = vec![
            doc! { "name": "Ana", "_id": 1 },
            doc! { "_id": 2, "age": 3, "tags": ["a"] },
        ];
        let result = documents_to_result(&documents, false, Instant::now());
        let names: Vec<&str> = result
            .columns
            .iter()
            .map(|column| column.name.as_str())
            .collect();

        assert_eq!(names, vec!["_id", "name", "age", "tags"]);
        assert_eq!(result.rows[0][2], Value::Null);
    }
}
