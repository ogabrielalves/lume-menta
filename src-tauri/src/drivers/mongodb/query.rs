use std::time::Instant;

use futures_util::TryStreamExt;
use mongodb::bson::{doc, Bson, Document};
use mongodb::{Collection, Database};

use super::mutations::ensure_writable;
use super::shell::{invalid_shell, parse_json_arg, parse_shell, ShellCall, ShellMethod};
use super::values::documents_to_result;
use crate::drivers::relational::rows::affected_result;
use crate::error::AppError;
use crate::models::QueryResult;

const READ_ONLY_COMMANDS: [&str; 7] = [
    "ping",
    "buildinfo",
    "listcollections",
    "listindexes",
    "dbstats",
    "collstats",
    "count",
];

pub async fn execute(
    database: &Database,
    is_read_only: bool,
    sql: &str,
    limit: usize,
) -> Result<QueryResult, AppError> {
    let text = sql.trim();
    let is_raw_command = text.starts_with('{');

    if is_raw_command {
        return run_command(database, is_read_only, text).await;
    }

    let call = parse_shell(text)?;

    run_shell(database, is_read_only, call, limit).await
}

async fn run_command(
    database: &Database,
    is_read_only: bool,
    text: &str,
) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let Bson::Document(command) = parse_json_arg(text)? else {
        return Err(invalid_shell());
    };
    let first_key = command.keys().next().map(|key| key.to_ascii_lowercase());
    let is_allowed = first_key
        .as_deref()
        .is_some_and(|key| READ_ONLY_COMMANDS.contains(&key));

    if !is_allowed {
        ensure_writable(is_read_only)?;
    }

    let output = database.run_command(command).await?;

    Ok(documents_to_result(&[output], false, start))
}

async fn run_shell(
    database: &Database,
    is_read_only: bool,
    call: ShellCall,
    limit: usize,
) -> Result<QueryResult, AppError> {
    let start = Instant::now();
    let collection = database.collection::<Document>(&call.collection);
    let Some(first) = call.methods.first() else {
        return Err(AppError::InvalidInput(
            "Informe o método, ex.: db.usuarios.find({})".to_string(),
        ));
    };

    match first.name.as_str() {
        "find" | "findOne" => find(&collection, &call, limit, start).await,
        "aggregate" => {
            let pipeline = first.list_arg(0)?;
            let documents: Vec<Document> =
                collection.aggregate(pipeline).await?.try_collect().await?;
            let has_more = documents.len() > limit;
            let page: Vec<Document> = documents.into_iter().take(limit).collect();

            Ok(documents_to_result(&page, has_more, start))
        }
        "countDocuments" => {
            let filter = first.document_arg(0)?.unwrap_or_default();
            let total = collection.count_documents(filter).await?;

            Ok(documents_to_result(
                &[doc! { "count": total as i64 }],
                false,
                start,
            ))
        }
        _ => run_write(&collection, is_read_only, first, start).await,
    }
}

async fn find(
    collection: &Collection<Document>,
    call: &ShellCall,
    limit: usize,
    start: Instant,
) -> Result<QueryResult, AppError> {
    let first = &call.methods[0];
    let is_single = first.name == "findOne";
    let filter = first.document_arg(0)?.unwrap_or_default();
    let projection = first.document_arg(1)?;
    let mut max_rows = if is_single { 1 } else { limit as i64 + 1 };
    let mut skip = 0;
    let mut sort = None;

    for method in call.methods.iter().skip(1) {
        match method.name.as_str() {
            "limit" => max_rows = max_rows.min(method.number_arg()?.max(1)),
            "skip" => skip = method.number_arg()?.max(0) as u64,
            "sort" => sort = method.document_arg(0)?,
            other => {
                return Err(AppError::InvalidInput(format!(
                    "O método .{other}() não é suportado depois de find."
                )))
            }
        }
    }

    let mut action = collection.find(filter).limit(max_rows).skip(skip);

    if let Some(sort) = sort {
        action = action.sort(sort);
    }

    if let Some(projection) = projection {
        action = action.projection(projection);
    }

    let documents: Vec<Document> = action.await?.try_collect().await?;
    let has_more = !is_single && documents.len() > limit;
    let page: Vec<Document> = documents.into_iter().take(limit).collect();

    Ok(documents_to_result(&page, has_more, start))
}

async fn run_write(
    collection: &Collection<Document>,
    is_read_only: bool,
    method: &ShellMethod,
    start: Instant,
) -> Result<QueryResult, AppError> {
    let is_known_write = [
        "insertOne",
        "insertMany",
        "updateOne",
        "updateMany",
        "deleteOne",
        "deleteMany",
    ]
    .contains(&method.name.as_str());

    if !is_known_write {
        return Err(AppError::InvalidInput(format!(
            "O método .{}() não é suportado. Use find, findOne, aggregate, countDocuments, \
             insertOne, insertMany, updateOne, updateMany, deleteOne ou deleteMany.",
            method.name
        )));
    }

    ensure_writable(is_read_only)?;

    if method.name == "insertMany" {
        let inserted = collection.insert_many(method.list_arg(0)?).await?;

        return Ok(affected_result(inserted.inserted_ids.len() as u64, start));
    }

    let filter = method.document_arg(0)?.unwrap_or_default();

    match method.name.as_str() {
        "insertOne" => {
            let inserted = collection.insert_one(filter).await?;

            Ok(documents_to_result(
                &[doc! { "insertedId": inserted.inserted_id }],
                false,
                start,
            ))
        }
        "deleteOne" => {
            let deleted = collection.delete_one(filter).await?;

            Ok(affected_result(deleted.deleted_count, start))
        }
        "deleteMany" => {
            let deleted = collection.delete_many(filter).await?;

            Ok(affected_result(deleted.deleted_count, start))
        }
        _ => {
            let update = method.document_arg(1)?.ok_or_else(|| {
                AppError::InvalidInput("Informe o documento de atualização.".to_string())
            })?;
            let updated = if method.name == "updateOne" {
                collection.update_one(filter, update).await?
            } else {
                collection.update_many(filter, update).await?
            };

            Ok(affected_result(updated.modified_count, start))
        }
    }
}
