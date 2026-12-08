use sqlx::{MySqlPool, Row};

use super::QUOTE;
use crate::drivers::relational::diagram;
use crate::drivers::relational::schema::{
    sort_objects, to_relations, RelationDirection, RelationRow,
};
use crate::error::AppError;
use crate::models::{
    ColumnInfo, Diagram, IndexInfo, Relation, SchemaObject, TableStructure, TriggerInfo,
};

const VIEW_KINDS: [&str; 2] = ["VIEW", "SYSTEM VIEW"];

const OBJECTS_SQL: &str = "select cast(table_name as char), cast(table_type as char) \
    from information_schema.tables where table_schema = ? \
    union \
    select cast(routine_name as char), 'fn' \
    from information_schema.routines where routine_schema = ? \
    union \
    select cast(trigger_name as char), 'tg' \
    from information_schema.triggers where trigger_schema = ?";

const COLUMNS_SQL: &str = "select cast(column_name as char), cast(column_type as char), \
    cast(is_nullable = 'YES' as signed), cast(column_default as char), \
    nullif(cast(column_comment as char), ''), cast(column_key = 'PRI' as signed) \
    from information_schema.columns where table_schema = ? and table_name = ? \
    order by ordinal_position";

const INDEXES_SQL: &str = "select cast(index_name as char), cast(min(non_unique) as signed), \
    cast(group_concat(column_name order by seq_in_index separator ', ') as char), \
    cast(min(index_type) as char) \
    from information_schema.statistics where table_schema = ? and table_name = ? \
    group by index_name order by index_name";

const TRIGGERS_SQL: &str = "select cast(trigger_name as char), cast(action_timing as char), \
    cast(event_manipulation as char), cast(action_statement as char) \
    from information_schema.triggers where event_object_schema = ? and event_object_table = ? \
    order by trigger_name";

const RELATIONS_SQL: &str = "select cast(constraint_name as char), cast(table_name as char), \
    cast(column_name as char), cast(referenced_table_name as char), \
    cast(referenced_column_name as char) \
    from information_schema.key_column_usage where referenced_table_name is not null and ";

const DATABASE_SIZE_SQL: &str =
    "select cast(coalesce(sum(data_length + index_length), 0) as unsigned) \
    from information_schema.tables where table_schema = database()";

type ColumnRow = (String, String, i64, Option<String>, Option<String>, i64);
type IndexRow = (String, i64, String, String);
type TriggerRow = (String, String, String, String);

pub async fn server_version(pool: &MySqlPool) -> Result<String, AppError> {
    let version: String = sqlx::query_scalar("select cast(version() as char)")
        .fetch_one(pool)
        .await?;

    Ok(format!("MySQL {version}"))
}

pub async fn database_size(pool: &MySqlPool) -> Result<u64, AppError> {
    let size: u64 = sqlx::query_scalar(DATABASE_SIZE_SQL)
        .fetch_one(pool)
        .await?;

    Ok(size)
}

pub async fn list_objects(pool: &MySqlPool, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
    let rows: Vec<(String, String)> = sqlx::query_as(OBJECTS_SQL)
        .bind(schema)
        .bind(schema)
        .bind(schema)
        .fetch_all(pool)
        .await?;

    Ok(sort_objects(rows, &VIEW_KINDS))
}

pub async fn load_columns(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
) -> Result<Vec<ColumnInfo>, AppError> {
    let rows: Vec<ColumnRow> = sqlx::query_as(COLUMNS_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    let columns = rows
        .into_iter()
        .map(
            |(name, type_name, is_nullable, default_value, comment, is_primary)| ColumnInfo {
                name,
                type_name,
                is_nullable: is_nullable != 0,
                default_value,
                comment,
                is_primary: is_primary != 0,
            },
        )
        .collect();

    Ok(columns)
}

async fn load_relations(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
    direction: RelationDirection,
) -> Result<Vec<Relation>, AppError> {
    let table_filter = match direction {
        RelationDirection::Outgoing => "table_schema = ? and table_name = ?",
        RelationDirection::Incoming => "referenced_table_schema = ? and referenced_table_name = ?",
    };
    let sql = format!("{RELATIONS_SQL}{table_filter} order by constraint_name, ordinal_position");

    let rows: Vec<RelationRow> = sqlx::query_as(&sql)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    Ok(to_relations(rows))
}

pub async fn describe_table(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
) -> Result<TableStructure, AppError> {
    let columns = load_columns(pool, schema, table).await?;

    let index_rows: Vec<IndexRow> = sqlx::query_as(INDEXES_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    let trigger_rows: Vec<TriggerRow> = sqlx::query_as(TRIGGERS_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    let relations = load_relations(pool, schema, table, RelationDirection::Outgoing).await?;

    let indexes = index_rows
        .iter()
        .map(|row| IndexInfo {
            name: row.0.clone(),
            definition: build_index_definition(table, row),
            is_unique: row.1 == 0,
            is_primary: row.0 == "PRIMARY",
        })
        .collect();

    let triggers = trigger_rows
        .iter()
        .map(|row| TriggerInfo {
            name: row.0.clone(),
            definition: build_trigger_definition(table, row),
        })
        .collect();

    Ok(TableStructure {
        columns,
        indexes,
        relations,
        triggers,
    })
}

pub async fn get_table_ddl(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
) -> Result<String, AppError> {
    let sql = format!("SHOW CREATE TABLE {}", QUOTE.qualified(schema, table));
    let row = sqlx::query(&sql).fetch_one(pool).await?;
    let ddl: String = row.try_get(1)?;

    Ok(format!("{ddl};"))
}

pub async fn get_diagram(pool: &MySqlPool, schema: &str, table: &str) -> Result<Diagram, AppError> {
    let mut relations = load_relations(pool, schema, table, RelationDirection::Outgoing).await?;
    relations.extend(load_relations(pool, schema, table, RelationDirection::Incoming).await?);

    let mut tables = Vec::new();

    for name in diagram::table_names(table, &relations) {
        let columns = load_columns(pool, schema, &name).await?;
        let outgoing = load_relations(pool, schema, &name, RelationDirection::Outgoing).await?;
        tables.push(diagram::diagram_table(name, columns, outgoing));
    }

    Ok(diagram::build(table, tables, relations))
}

fn build_index_definition(table: &str, row: &IndexRow) -> String {
    let (name, non_unique, columns, index_type) = row;
    let is_primary = name == "PRIMARY";

    if is_primary {
        return format!("PRIMARY KEY ({columns}) USING {index_type}");
    }

    let is_unique = *non_unique == 0;
    let unique = if is_unique { "UNIQUE " } else { "" };

    format!(
        "CREATE {unique}INDEX {} ON {} ({columns}) USING {index_type}",
        QUOTE.identifier(name),
        QUOTE.identifier(table)
    )
}

fn build_trigger_definition(table: &str, row: &TriggerRow) -> String {
    let (name, timing, event, statement) = row;

    format!(
        "CREATE TRIGGER {} {timing} {event} ON {} FOR EACH ROW {statement}",
        QUOTE.identifier(name),
        QUOTE.identifier(table)
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ObjectKind;

    #[test]
    fn sorts_tables_then_views_then_functions_then_triggers() {
        let rows = vec![
            ("audit_users".to_string(), "tg".to_string()),
            ("calc_total".to_string(), "fn".to_string()),
            ("users_view".to_string(), "VIEW".to_string()),
            ("users".to_string(), "BASE TABLE".to_string()),
        ];

        let objects = sort_objects(rows, &VIEW_KINDS);
        let kinds: Vec<ObjectKind> = objects.iter().map(|object| object.kind).collect();

        assert_eq!(
            kinds,
            [
                ObjectKind::Table,
                ObjectKind::View,
                ObjectKind::Function,
                ObjectKind::Trigger
            ]
        );
    }

    #[test]
    fn describes_indexes_and_triggers() {
        let primary = (
            "PRIMARY".to_string(),
            0,
            "id".to_string(),
            "BTREE".to_string(),
        );
        let unique = (
            "uq_email".to_string(),
            0,
            "email".to_string(),
            "BTREE".to_string(),
        );
        let plain = (
            "idx_name".to_string(),
            1,
            "a, b".to_string(),
            "BTREE".to_string(),
        );
        let trigger = (
            "audit".to_string(),
            "AFTER".to_string(),
            "INSERT".to_string(),
            "SET @x = 1".to_string(),
        );

        assert_eq!(
            build_index_definition("users", &primary),
            "PRIMARY KEY (id) USING BTREE"
        );
        assert_eq!(
            build_index_definition("users", &unique),
            "CREATE UNIQUE INDEX `uq_email` ON `users` (email) USING BTREE"
        );
        assert_eq!(
            build_index_definition("users", &plain),
            "CREATE INDEX `idx_name` ON `users` (a, b) USING BTREE"
        );
        assert_eq!(
            build_trigger_definition("users", &trigger),
            "CREATE TRIGGER `audit` AFTER INSERT ON `users` FOR EACH ROW SET @x = 1"
        );
    }
}
