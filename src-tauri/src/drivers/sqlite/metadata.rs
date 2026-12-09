use sqlx::SqlitePool;

use crate::drivers::relational::diagram;
use crate::drivers::relational::schema::{sort_objects, to_relations, RelationRow};
use crate::error::AppError;
use crate::models::{
    ColumnInfo, Diagram, IndexInfo, Relation, SchemaObject, TableStructure, TriggerInfo,
};

const VIEW_KINDS: [&str; 1] = ["view"];
const PRIMARY_ORIGIN: &str = "pk";

const OBJECTS_SQL: &str = "select name, case type when 'trigger' then 'tg' else type end \
    from sqlite_master where type in ('table', 'view', 'trigger') and name not like 'sqlite_%'";
const COLUMNS_SQL: &str =
    "select name, type, \"notnull\", dflt_value, pk from pragma_table_info(?) order by cid";
const INDEX_LIST_SQL: &str = "select name, \"unique\", origin from pragma_index_list(?)";
const INDEX_COLUMNS_SQL: &str = "select name from pragma_index_info(?) order by seqno";
const INDEX_SOURCE_SQL: &str =
    "select sql from sqlite_master where type = 'index' and name = ? and sql is not null";
const TRIGGERS_SQL: &str =
    "select name, sql from sqlite_master where type = 'trigger' and tbl_name = ?";
const RELATIONS_SQL: &str = "select 'fk_' || m.name || '_' || f.id, m.name, f.\"from\", \
    f.\"table\", coalesce(f.\"to\", '') \
    from sqlite_master m, pragma_foreign_key_list(m.name) f where m.type = 'table'";
const DDL_SQL: &str = "select sql from sqlite_master \
    where tbl_name = ? and sql is not null and name not like 'sqlite_%' \
    order by case type when 'table' then 0 when 'view' then 0 when 'index' then 1 else 2 end, name";

type ColumnRow = (String, String, i64, Option<String>, i64);
type IndexRow = (String, i64, String);

pub async fn server_version(pool: &SqlitePool) -> Result<String, AppError> {
    let version: String = sqlx::query_scalar("select sqlite_version()")
        .fetch_one(pool)
        .await?;

    Ok(format!("SQLite {version}"))
}

pub fn database_size(file_path: &str) -> Result<u64, AppError> {
    let metadata = std::fs::metadata(file_path).map_err(AppError::storage)?;

    Ok(metadata.len())
}

pub async fn list_objects(pool: &SqlitePool) -> Result<Vec<SchemaObject>, AppError> {
    let rows: Vec<(String, String)> = sqlx::query_as(OBJECTS_SQL).fetch_all(pool).await?;

    Ok(sort_objects(rows, &VIEW_KINDS))
}

pub async fn load_columns(pool: &SqlitePool, table: &str) -> Result<Vec<ColumnInfo>, AppError> {
    let rows: Vec<ColumnRow> = sqlx::query_as(COLUMNS_SQL)
        .bind(table)
        .fetch_all(pool)
        .await?;

    let columns = rows
        .into_iter()
        .map(
            |(name, type_name, is_not_null, default_value, primary_position)| ColumnInfo {
                name,
                type_name: type_name.to_lowercase(),
                is_nullable: is_not_null == 0 && primary_position == 0,
                default_value,
                comment: None,
                is_primary: primary_position > 0,
            },
        )
        .collect();

    Ok(columns)
}

async fn load_relations(
    pool: &SqlitePool,
    table: &str,
    is_outgoing: bool,
) -> Result<Vec<Relation>, AppError> {
    let rows: Vec<RelationRow> = sqlx::query_as(RELATIONS_SQL).fetch_all(pool).await?;
    let mut relations = to_relations(rows);

    for relation in relations
        .iter_mut()
        .filter(|relation| relation.to_column.is_empty())
    {
        relation.to_column = primary_column_of(pool, &relation.to_table).await?;
    }

    relations.retain(|relation| {
        if is_outgoing {
            relation.from_table == table
        } else {
            relation.to_table == table
        }
    });

    Ok(relations)
}

async fn primary_column_of(pool: &SqlitePool, table: &str) -> Result<String, AppError> {
    let columns = load_columns(pool, table).await?;

    Ok(columns
        .into_iter()
        .find(|column| column.is_primary)
        .map(|column| column.name)
        .unwrap_or_default())
}

async fn load_indexes(pool: &SqlitePool, table: &str) -> Result<Vec<IndexInfo>, AppError> {
    let rows: Vec<IndexRow> = sqlx::query_as(INDEX_LIST_SQL)
        .bind(table)
        .fetch_all(pool)
        .await?;
    let mut indexes = Vec::with_capacity(rows.len());

    for (name, is_unique, origin) in rows {
        let index_columns: Vec<String> = sqlx::query_scalar(INDEX_COLUMNS_SQL)
            .bind(&name)
            .fetch_all(pool)
            .await?;
        let source: Option<String> = sqlx::query_scalar(INDEX_SOURCE_SQL)
            .bind(&name)
            .fetch_optional(pool)
            .await?;
        let is_unique = is_unique != 0;
        let unique = if is_unique { "UNIQUE " } else { "" };
        let definition =
            source.unwrap_or_else(|| format!("{unique}({})", index_columns.join(", ")));

        indexes.push(IndexInfo {
            name,
            definition,
            is_unique,
            is_primary: origin == PRIMARY_ORIGIN,
        });
    }

    Ok(indexes)
}

fn implicit_primary_index(columns: &[ColumnInfo], indexes: &[IndexInfo]) -> Option<IndexInfo> {
    let has_primary_index = indexes.iter().any(|index| index.is_primary);
    let primary_columns: Vec<&str> = columns
        .iter()
        .filter(|column| column.is_primary)
        .map(|column| column.name.as_str())
        .collect();
    let has_primary_columns = !primary_columns.is_empty();

    if has_primary_index || !has_primary_columns {
        return None;
    }

    Some(IndexInfo {
        name: "PRIMARY".to_string(),
        definition: format!("PRIMARY KEY ({})", primary_columns.join(", ")),
        is_unique: true,
        is_primary: true,
    })
}

pub async fn describe_table(pool: &SqlitePool, table: &str) -> Result<TableStructure, AppError> {
    let columns = load_columns(pool, table).await?;
    let mut indexes = load_indexes(pool, table).await?;

    if let Some(primary) = implicit_primary_index(&columns, &indexes) {
        indexes.insert(0, primary);
    }

    let trigger_rows: Vec<(String, String)> = sqlx::query_as(TRIGGERS_SQL)
        .bind(table)
        .fetch_all(pool)
        .await?;
    let triggers = trigger_rows
        .into_iter()
        .map(|(name, definition)| TriggerInfo { name, definition })
        .collect();
    let relations = load_relations(pool, table, true).await?;

    Ok(TableStructure {
        columns,
        indexes,
        relations,
        triggers,
    })
}

pub async fn get_table_ddl(pool: &SqlitePool, table: &str) -> Result<String, AppError> {
    let statements: Vec<String> = sqlx::query_scalar(DDL_SQL)
        .bind(table)
        .fetch_all(pool)
        .await?;
    let has_statements = !statements.is_empty();

    if !has_statements {
        return Err(AppError::InvalidInput(format!(
            "Tabela {table} não encontrada."
        )));
    }

    Ok(statements
        .iter()
        .map(|statement| format!("{statement};"))
        .collect::<Vec<_>>()
        .join("\n\n"))
}

pub async fn get_diagram(pool: &SqlitePool, table: &str) -> Result<Diagram, AppError> {
    let mut relations = load_relations(pool, table, true).await?;
    relations.extend(load_relations(pool, table, false).await?);

    let mut tables = Vec::new();

    for name in diagram::table_names(table, &relations) {
        let columns = load_columns(pool, &name).await?;
        let outgoing = load_relations(pool, &name, true).await?;
        tables.push(diagram::diagram_table(name, columns, outgoing));
    }

    Ok(diagram::build(table, tables, relations))
}
