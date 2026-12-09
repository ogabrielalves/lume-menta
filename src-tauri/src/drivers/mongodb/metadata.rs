use futures_util::TryStreamExt;
use mongodb::bson::{doc, Bson, Document};
use mongodb::results::CollectionType;
use mongodb::Database;

use super::values::{collect_fields, ID_FIELD};
use crate::error::AppError;
use crate::models::{
    ColumnInfo, Diagram, DiagramColumn, DiagramTable, IndexInfo, ObjectKind, SchemaObject,
    TableStructure,
};

const SAMPLE_SIZE: i64 = 100;
const ID_INDEX: &str = "_id_";

pub async fn server_version(database: &Database) -> Result<String, AppError> {
    let info = database.run_command(doc! { "buildInfo": 1 }).await?;
    let version = info.get_str("version").unwrap_or("desconhecida");

    Ok(format!("MongoDB {version}"))
}

fn number_of(document: &Document, key: &str) -> u64 {
    match document.get(key) {
        Some(Bson::Int32(number)) => u64::try_from(*number).unwrap_or(0),
        Some(Bson::Int64(number)) => u64::try_from(*number).unwrap_or(0),
        Some(Bson::Double(number)) => *number as u64,
        _ => 0,
    }
}

pub async fn database_size(database: &Database) -> Result<u64, AppError> {
    let stats = database.run_command(doc! { "dbStats": 1 }).await?;

    Ok(number_of(&stats, "dataSize") + number_of(&stats, "indexSize"))
}

pub async fn list_objects(database: &Database) -> Result<Vec<SchemaObject>, AppError> {
    let specs: Vec<_> = database.list_collections().await?.try_collect().await?;

    let mut objects: Vec<SchemaObject> = specs
        .into_iter()
        .filter(|spec| !spec.name.starts_with("system."))
        .map(|spec| SchemaObject {
            kind: if spec.collection_type == CollectionType::View {
                ObjectKind::View
            } else {
                ObjectKind::Table
            },
            name: spec.name,
        })
        .collect();

    objects.sort_by(|a, b| (a.kind as u8, &a.name).cmp(&(b.kind as u8, &b.name)));

    Ok(objects)
}

pub async fn sample_fields(
    database: &Database,
    collection: &str,
) -> Result<Vec<(String, String)>, AppError> {
    let documents: Vec<Document> = database
        .collection::<Document>(collection)
        .find(doc! {})
        .limit(SAMPLE_SIZE)
        .await?
        .try_collect()
        .await?;

    Ok(collect_fields(&documents))
}

pub async fn describe_table(
    database: &Database,
    collection: &str,
) -> Result<TableStructure, AppError> {
    let fields = sample_fields(database, collection).await?;
    let columns = fields
        .into_iter()
        .map(|(name, type_name)| {
            let is_id = name == ID_FIELD;

            ColumnInfo {
                name,
                type_name,
                is_nullable: !is_id,
                default_value: None,
                comment: None,
                is_primary: is_id,
            }
        })
        .collect();

    let models: Vec<_> = database
        .collection::<Document>(collection)
        .list_indexes()
        .await?
        .try_collect()
        .await?;

    let indexes = models
        .into_iter()
        .map(|model| {
            let options = model.options.unwrap_or_default();
            let name = options.name.unwrap_or_default();
            let is_id_index = name == ID_INDEX;

            IndexInfo {
                is_primary: is_id_index,
                is_unique: options.unique.unwrap_or(false) || is_id_index,
                definition: Bson::Document(model.keys)
                    .into_relaxed_extjson()
                    .to_string(),
                name,
            }
        })
        .collect();

    Ok(TableStructure {
        columns,
        indexes,
        relations: Vec::new(),
        triggers: Vec::new(),
    })
}

pub async fn get_table_ddl(database: &Database, collection: &str) -> Result<String, AppError> {
    let structure = describe_table(database, collection).await?;
    let name = Bson::String(collection.to_string()).into_relaxed_extjson();
    let mut script = format!("db.createCollection({name});");

    for index in structure.indexes.iter().filter(|index| !index.is_primary) {
        let unique = if index.is_unique {
            ", {\"unique\": true}"
        } else {
            ""
        };

        script.push_str(&format!(
            "\n\ndb.getCollection({name}).createIndex({}{unique});",
            index.definition
        ));
    }

    Ok(script)
}

pub async fn get_diagram(database: &Database, collection: &str) -> Result<Diagram, AppError> {
    let structure = describe_table(database, collection).await?;
    let columns = structure
        .columns
        .into_iter()
        .map(|column| DiagramColumn {
            name: column.name,
            type_name: column.type_name,
            is_primary: column.is_primary,
            is_foreign: false,
        })
        .collect();

    Ok(Diagram {
        focus_table: collection.to_string(),
        tables: vec![DiagramTable {
            name: collection.to_string(),
            columns,
        }],
        relations: Vec::new(),
    })
}
