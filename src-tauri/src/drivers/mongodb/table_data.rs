use std::time::Instant;

use futures_util::TryStreamExt;
use mongodb::bson::{doc, Bson, Document};
use mongodb::Database;
use serde_json::Value;

use super::metadata::sample_fields;
use super::values::{bson_to_value, coerce_for_field, collect_fields, ID_FIELD};
use crate::drivers::common::{elapsed_ms, parse_list_values};
use crate::error::AppError;
use crate::models::{Column, FilterOperator, QueryResult, TableFilter, TableSort};

pub async fn count_rows(
    database: &Database,
    table: &str,
    filter: Option<&TableFilter>,
) -> Result<u64, AppError> {
    let total = database
        .collection::<Document>(table)
        .count_documents(build_filter(filter)?)
        .await?;

    Ok(total)
}

pub async fn fetch_rows(
    database: &Database,
    table: &str,
    filter: Option<&TableFilter>,
    sort: Option<&TableSort>,
    limit: u32,
    offset: u32,
) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let collection = database.collection::<Document>(table);
    let mut action = collection
        .find(build_filter(filter)?)
        .skip(u64::from(offset))
        .limit(i64::from(limit) + 1);

    if let Some(sort) = sort {
        let direction = if sort.is_descending { -1 } else { 1 };
        action = action.sort(doc! { sort.column.as_str(): direction });
    }

    let fetched: Vec<Document> = action.await?.try_collect().await?;
    let page_size = limit as usize;
    let has_more = fetched.len() > page_size;
    let page: Vec<Document> = fetched.into_iter().take(page_size).collect();

    let mut fields = sample_fields(database, table).await?;

    for (name, label) in collect_fields(&page) {
        let is_known = fields.iter().any(|(known, _)| known == &name);

        if !is_known {
            fields.push((name, label));
        }
    }

    let rows = page
        .iter()
        .map(|document| {
            fields
                .iter()
                .map(|(name, _)| document.get(name).map_or(Value::Null, bson_to_value))
                .collect()
        })
        .collect();

    let columns = fields
        .into_iter()
        .map(|(name, type_name)| Column { name, type_name })
        .collect();

    Ok(QueryResult {
        columns,
        rows,
        affected_rows: 0,
        elapsed_ms: elapsed_ms(start),
        has_more,
    })
}

fn candidates(field: &str, text: &str) -> Vec<Bson> {
    let coerced = coerce_for_field(field, text);
    let is_text_only = matches!(coerced, Bson::String(_)) || field == ID_FIELD;

    if is_text_only {
        return vec![coerced];
    }

    vec![coerced, Bson::String(text.to_string())]
}

fn like_to_regex(pattern: &str) -> String {
    let mut regex = String::from("^");

    for character in pattern.chars() {
        match character {
            '%' => regex.push_str(".*"),
            '_' => regex.push('.'),
            other => regex.push_str(&escape_regex(other)),
        }
    }

    regex.push('$');
    regex
}

fn escape_regex(character: char) -> String {
    let is_special = "\\.+*?()|[]{}^$#&-~".contains(character);

    if is_special {
        return format!("\\{character}");
    }

    character.to_string()
}

fn regex_filter(field: &str, pattern: &str, is_case_insensitive: bool) -> Document {
    let options = if is_case_insensitive { "si" } else { "s" };

    doc! { field: { "$regex": like_to_regex(pattern), "$options": options } }
}

pub fn build_filter(filter: Option<&TableFilter>) -> Result<Document, AppError> {
    let Some(filter) = filter else {
        return Ok(doc! {});
    };

    let field = filter.column.as_str();
    let has_column = !field.is_empty();

    if !has_column {
        return Ok(doc! {});
    }

    let value = filter.value.as_str();
    let single = || coerce_for_field(field, value);

    let document = match filter.operator {
        FilterOperator::Equals => doc! { field: { "$in": candidates(field, value) } },
        FilterOperator::NotEquals => doc! { field: { "$nin": candidates(field, value) } },
        FilterOperator::Like => regex_filter(field, value, false),
        FilterOperator::Ilike => regex_filter(field, value, true),
        FilterOperator::NotLike => doc! { "$nor": [regex_filter(field, value, false)] },
        FilterOperator::NotIlike => doc! { "$nor": [regex_filter(field, value, true)] },
        FilterOperator::LessThan => doc! { field: { "$lt": single() } },
        FilterOperator::LessThanOrEqual => doc! { field: { "$lte": single() } },
        FilterOperator::GreaterThan => doc! { field: { "$gt": single() } },
        FilterOperator::GreaterThanOrEqual => doc! { field: { "$gte": single() } },
        FilterOperator::In | FilterOperator::NotIn => {
            let items = parse_list_values(value)?;
            let values: Vec<Bson> = items
                .iter()
                .flat_map(|item| candidates(field, item))
                .collect();
            let is_in = filter.operator == FilterOperator::In;
            let operator = if is_in { "$in" } else { "$nin" };

            doc! { field: { operator: values } }
        }
        FilterOperator::IsNull => doc! { field: Bson::Null },
        FilterOperator::IsNotNull => doc! { field: { "$ne": Bson::Null } },
    };

    Ok(document)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: column.to_string(),
            operator,
            value: value.to_string(),
        }
    }

    #[test]
    fn equality_filter_matches_number_and_text_forms() {
        let document = build_filter(Some(&filter("age", FilterOperator::Equals, "30"))).unwrap();
        let expected = doc! { "age": { "$in": [Bson::Int64(30), Bson::String("30".to_string())] } };

        assert_eq!(document, expected);
    }

    #[test]
    fn converts_like_patterns_to_anchored_regex() {
        assert_eq!(like_to_regex("a%b_c.d"), "^a.*b.c\\.d$");
    }

    #[test]
    fn rejects_empty_in_list() {
        let result = build_filter(Some(&filter("age", FilterOperator::In, " , ")));

        assert!(result.is_err());
    }
}
