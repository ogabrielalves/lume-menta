use mongodb::bson::{Bson, Document};
use serde_json::Value;

use crate::error::AppError;

const JSON_HINT: &str = "Use JSON estrito, com as chaves entre aspas. \
    Ex.: db.usuarios.find({\"idade\": {\"$gt\": 18}})";

#[derive(Debug)]
pub struct ShellMethod {
    pub name: String,
    pub args: Vec<String>,
}

#[derive(Debug)]
pub struct ShellCall {
    pub collection: String,
    pub methods: Vec<ShellMethod>,
}

pub fn parse_json_arg(text: &str) -> Result<Bson, AppError> {
    let value: Value = serde_json::from_str(text).map_err(|error| {
        AppError::InvalidInput(format!("Argumento inválido: {error}. {JSON_HINT}"))
    })?;

    Bson::try_from(value)
        .map_err(|error| AppError::InvalidInput(format!("Argumento inválido: {error}")))
}

impl ShellMethod {
    pub fn document_arg(&self, index: usize) -> Result<Option<Document>, AppError> {
        let Some(text) = self.args.get(index) else {
            return Ok(None);
        };

        match parse_json_arg(text)? {
            Bson::Document(document) => Ok(Some(document)),
            _ => Err(AppError::InvalidInput(format!(
                "O argumento {} de .{}() deve ser um objeto JSON.",
                index + 1,
                self.name
            ))),
        }
    }

    pub fn list_arg(&self, index: usize) -> Result<Vec<Document>, AppError> {
        let text = self
            .args
            .get(index)
            .ok_or_else(|| AppError::InvalidInput("Informe uma lista JSON.".to_string()))?;

        match parse_json_arg(text)? {
            Bson::Array(items) => items
                .into_iter()
                .map(|item| match item {
                    Bson::Document(document) => Ok(document),
                    _ => Err(AppError::InvalidInput(
                        "Cada item da lista deve ser um objeto JSON.".to_string(),
                    )),
                })
                .collect(),
            _ => Err(AppError::InvalidInput(
                "O argumento deve ser uma lista JSON.".to_string(),
            )),
        }
    }

    pub fn number_arg(&self) -> Result<i64, AppError> {
        let text = self.args.first().map_or("", String::as_str);

        text.trim().parse::<i64>().map_err(|_| {
            AppError::InvalidInput(format!(
                "O argumento de .{}() deve ser um número.",
                self.name
            ))
        })
    }
}

fn find_closing(text: &str, open_index: usize) -> Option<usize> {
    let mut depth = 0;
    let mut quote: Option<char> = None;
    let mut is_escaped = false;

    for (index, character) in text
        .char_indices()
        .skip_while(|(index, _)| *index < open_index)
    {
        if let Some(open_quote) = quote {
            let is_closing_quote = character == open_quote && !is_escaped;
            is_escaped = character == '\\' && !is_escaped;

            if is_closing_quote {
                quote = None;
            }

            continue;
        }

        match character {
            '"' | '\'' => quote = Some(character),
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => {
                depth -= 1;

                if depth == 0 {
                    return Some(index);
                }
            }
            _ => {}
        }
    }

    None
}

fn split_arguments(text: &str) -> Vec<String> {
    let mut parts = Vec::new();
    let mut current = String::new();
    let mut depth = 0;
    let mut quote: Option<char> = None;
    let mut is_escaped = false;

    for character in text.chars() {
        if let Some(open_quote) = quote {
            current.push(character);
            let is_closing_quote = character == open_quote && !is_escaped;
            is_escaped = character == '\\' && !is_escaped;

            if is_closing_quote {
                quote = None;
            }

            continue;
        }

        match character {
            '"' | '\'' => {
                quote = Some(character);
                current.push(character);
            }
            '(' | '[' | '{' => {
                depth += 1;
                current.push(character);
            }
            ')' | ']' | '}' => {
                depth -= 1;
                current.push(character);
            }
            ',' if depth == 0 => {
                parts.push(current.trim().to_string());
                current.clear();
            }
            other => current.push(other),
        }
    }

    let last = current.trim();
    let has_last = !last.is_empty();

    if has_last {
        parts.push(last.to_string());
    }

    parts
}

pub fn invalid_shell() -> AppError {
    AppError::InvalidInput(format!(
        "Consulta inválida. Escreva no formato db.colecao.find({{}}). {JSON_HINT}"
    ))
}

pub fn parse_shell(input: &str) -> Result<ShellCall, AppError> {
    let text = input.trim().trim_end_matches(';').trim();
    let rest = text.strip_prefix("db.").ok_or_else(invalid_shell)?;

    let (collection, mut remaining) = if let Some(after) = rest.strip_prefix("getCollection(") {
        let close = after.find(')').ok_or_else(invalid_shell)?;
        let name = after[..close]
            .trim()
            .trim_matches(|c| c == '"' || c == '\'');

        (name.to_string(), after[close + 1..].to_string())
    } else {
        let dot = rest.find('.').ok_or_else(invalid_shell)?;

        (rest[..dot].to_string(), rest[dot..].to_string())
    };

    let mut methods = Vec::new();

    while !remaining.trim().is_empty() {
        let after_dot = remaining
            .trim_start()
            .strip_prefix('.')
            .ok_or_else(invalid_shell)?;
        let open = after_dot.find('(').ok_or_else(invalid_shell)?;
        let close = find_closing(after_dot, open).ok_or_else(invalid_shell)?;

        methods.push(ShellMethod {
            name: after_dot[..open].trim().to_string(),
            args: split_arguments(&after_dot[open + 1..close]),
        });
        remaining = after_dot[close + 1..].to_string();
    }

    let has_collection = !collection.is_empty();

    if !has_collection {
        return Err(invalid_shell());
    }

    Ok(ShellCall {
        collection,
        methods,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_find_with_filter_and_chain() {
        let call =
            parse_shell("db.users.find({\"age\": {\"$gt\": 18}}).limit(5).sort({\"age\": -1});")
                .unwrap();

        assert_eq!(call.collection, "users");
        assert_eq!(call.methods.len(), 3);
        assert_eq!(call.methods[0].name, "find");
        assert_eq!(call.methods[1].number_arg().unwrap(), 5);
        assert!(call.methods[0]
            .document_arg(0)
            .unwrap()
            .unwrap()
            .contains_key("age"));
    }

    #[test]
    fn keeps_commas_and_parentheses_inside_strings() {
        let call = parse_shell("db.users.find({\"name\": \"a, (b)\"}, {\"name\": 1})").unwrap();

        assert_eq!(call.methods[0].args.len(), 2);
    }

    #[test]
    fn parses_get_collection_form() {
        let call = parse_shell("db.getCollection(\"my.logs\").countDocuments()").unwrap();

        assert_eq!(call.collection, "my.logs");
        assert_eq!(call.methods[0].name, "countDocuments");
        assert!(call.methods[0].args.is_empty());
    }

    #[test]
    fn rejects_text_that_is_not_a_shell_call() {
        assert!(parse_shell("select * from users").is_err());
        assert!(parse_shell("db.users").is_err());
    }

    #[test]
    fn explains_unquoted_keys() {
        let call = parse_shell("db.users.find({age: 1})").unwrap();
        let error = call.methods[0].document_arg(0).unwrap_err();

        assert!(error.to_string().contains("JSON estrito"));
    }
}
