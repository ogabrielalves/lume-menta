use std::time::Instant;

use scylla::{
    client::session::Session,
    response::{PagingState, PagingStateResponse},
    statement::Statement,
};
use serde_json::Value;

use super::errors::query_error;
use super::results::{read_rows, to_json_row};
use super::PAGE_ROWS;
use crate::drivers::common::elapsed_ms;
use crate::error::AppError;
use crate::models::QueryResult;

const READ_ONLY_KEYWORDS: [&str; 5] = ["select", "list", "describe", "desc", "use"];

pub fn is_read_only_statement(cql: &str) -> bool {
    let first_word = strip_leading_comments(cql)
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    READ_ONLY_KEYWORDS.contains(&first_word.as_str())
}

fn strip_leading_comments(cql: &str) -> &str {
    let trimmed = cql.trim_start();
    let is_line_comment = trimmed.starts_with("--") || trimmed.starts_with("//");

    if is_line_comment {
        let rest = trimmed.split_once('\n').map_or("", |(_, rest)| rest);
        return strip_leading_comments(rest);
    }

    match trimmed.strip_prefix("/*") {
        Some(comment) => {
            strip_leading_comments(comment.split_once("*/").map_or("", |(_, rest)| rest))
        }
        None => trimmed,
    }
}

pub async fn execute(session: &Session, cql: &str, limit: usize) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let mut statement = Statement::new(cql);
    statement.set_page_size(i32::try_from(limit.clamp(1, PAGE_ROWS)).unwrap_or(1));
    let mut paging_state = PagingState::start();
    let mut columns = Vec::new();
    let mut rows: Vec<Vec<Value>> = Vec::new();
    let mut has_more = false;

    loop {
        let (result, next) = session
            .query_single_page(statement.clone(), &[], paging_state)
            .await
            .map_err(query_error)?;
        let is_without_rows = result.result_not_rows().is_ok();

        if is_without_rows {
            break;
        }

        let (page_columns, page_rows) = read_rows(result)?;
        columns = page_columns;
        let room = limit.saturating_sub(rows.len());
        let has_overflow = page_rows.len() > room;
        rows.extend(page_rows.iter().take(room).map(to_json_row));

        let PagingStateResponse::HasMorePages { state } = next else {
            has_more = has_overflow;
            break;
        };

        let is_full = rows.len() >= limit;

        if is_full {
            has_more = true;
            break;
        }

        paging_state = state;
    }

    Ok(QueryResult {
        columns,
        rows,
        affected_rows: 0,
        elapsed_ms: elapsed_ms(start),
        has_more,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_only_reads_on_read_only_statements() {
        assert!(is_read_only_statement("SELECT * FROM t"));
        assert!(is_read_only_statement(
            "-- nota\n/* outra */ describe tables"
        ));
        assert!(!is_read_only_statement("/* select */ DELETE FROM t"));
        assert!(!is_read_only_statement("BEGIN BATCH APPLY BATCH"));
    }
}
