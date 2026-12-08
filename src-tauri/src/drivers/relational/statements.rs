use crate::drivers::common::Quote;
use crate::error::AppError;
use crate::models::TableSort;

const ROW_RETURNING_KEYWORDS: [&str; 8] = [
    "select", "with", "show", "explain", "values", "table", "describe", "desc",
];

pub fn is_row_returning(sql: &str) -> bool {
    let trimmed = sql.trim_start_matches(|c: char| c == '(' || c.is_whitespace());
    let first_word = trimmed
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    let has_row_keyword = ROW_RETURNING_KEYWORDS.contains(&first_word.as_str());
    let has_returning_clause = sql.to_ascii_lowercase().contains("returning");

    has_row_keyword || has_returning_clause
}

pub fn build_count_sql(quote: Quote, schema: &str, table: &str, filter_sql: &str) -> String {
    format!(
        "SELECT COUNT(*) FROM {}{filter_sql}",
        quote.qualified(schema, table)
    )
}

pub fn build_order_clause(
    quote: Quote,
    schema: &str,
    table: &str,
    sort: Option<&TableSort>,
    column_names: &[String],
) -> Result<String, AppError> {
    let Some(sort) = sort else {
        return Ok(String::new());
    };

    let is_known_column = column_names.contains(&sort.column);

    if !is_known_column {
        return Err(AppError::InvalidInput(format!(
            "Coluna {} não existe na tabela.",
            sort.column
        )));
    }

    let direction = if sort.is_descending { "DESC" } else { "ASC" };

    Ok(format!(
        " ORDER BY {}.{} {direction}",
        quote.qualified(schema, table),
        quote.identifier(&sort.column)
    ))
}

pub fn page_clause(limit: u32, offset: u32) -> String {
    let page_size = u64::from(limit) + 1;

    format!(" LIMIT {page_size} OFFSET {offset}")
}

#[cfg(test)]
mod tests {
    use super::*;

    const QUOTE: Quote = Quote('"');

    fn names(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    #[test]
    fn detects_row_returning_statements() {
        assert!(is_row_returning("SELECT 1"));
        assert!(is_row_returning("  with x as (select 1) select * from x"));
        assert!(is_row_returning("(select 1) union (select 2)"));
        assert!(is_row_returning("EXPLAIN select 1"));
        assert!(is_row_returning("insert into t values (1) returning id"));
    }

    #[test]
    fn detects_statements_without_rows() {
        assert!(!is_row_returning("update t set a = 1"));
        assert!(!is_row_returning("DELETE FROM t"));
        assert!(!is_row_returning("create table t (id int)"));
        assert!(!is_row_returning(""));
    }

    #[test]
    fn builds_count_sql() {
        assert_eq!(
            build_count_sql(QUOTE, "public", "users", ""),
            "SELECT COUNT(*) FROM \"public\".\"users\""
        );
    }

    #[test]
    fn builds_order_clause_on_the_original_column() {
        let sort = TableSort {
            column: "id".to_string(),
            is_descending: true,
        };

        let clause = build_order_clause(QUOTE, "public", "users", Some(&sort), &names(&["id"]));

        assert_eq!(
            clause.unwrap_or_default(),
            " ORDER BY \"public\".\"users\".\"id\" DESC"
        );
    }

    #[test]
    fn rejects_order_on_unknown_column() {
        let sort = TableSort {
            column: "x\"; drop table users; --".to_string(),
            is_descending: false,
        };

        let clause = build_order_clause(QUOTE, "public", "users", Some(&sort), &names(&["id"]));

        assert!(clause.is_err());
    }

    #[test]
    fn asks_for_one_extra_row_to_know_there_is_more() {
        assert_eq!(page_clause(1000, 2000), " LIMIT 1001 OFFSET 2000");
    }
}
