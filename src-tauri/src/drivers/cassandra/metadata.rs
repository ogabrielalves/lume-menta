use scylla::{client::session::Session, value::Row};

use super::errors::query_error;
use super::results::{options_at, read_rows, system_rows, system_statement, text_at};
use super::QUOTE;
use crate::drivers::common::{table_not_found, unknown_column};
use crate::error::AppError;
use crate::models::{
    ColumnInfo, Diagram, DiagramColumn, DiagramTable, IndexInfo, ObjectKind, SchemaObject,
    TableStructure, TriggerInfo,
};

pub const PARTITION_KEY: &str = "partition_key";
pub const CLUSTERING_KEY: &str = "clustering";

const COLUMNS_CQL: &str = "SELECT column_name, type, kind, position, clustering_order \
    FROM system_schema.columns WHERE keyspace_name = ? AND table_name = ?";
const TABLES_CQL: &str = "SELECT table_name FROM system_schema.tables WHERE keyspace_name = ?";
const VIEWS_CQL: &str = "SELECT view_name FROM system_schema.views WHERE keyspace_name = ?";
const VIEW_CQL: &str =
    "SELECT view_name FROM system_schema.views WHERE keyspace_name = ? AND view_name = ?";
const FUNCTIONS_CQL: &str =
    "SELECT function_name FROM system_schema.functions WHERE keyspace_name = ?";
const ALL_TRIGGERS_CQL: &str =
    "SELECT trigger_name FROM system_schema.triggers WHERE keyspace_name = ?";
const TABLE_TRIGGERS_CQL: &str = "SELECT trigger_name, options FROM system_schema.triggers \
    WHERE keyspace_name = ? AND table_name = ?";
const INDEXES_CQL: &str = "SELECT index_name, options FROM system_schema.indexes \
    WHERE keyspace_name = ? AND table_name = ?";

#[derive(Debug, Clone)]
pub struct ColumnMeta {
    pub name: String,
    pub type_name: String,
    pub kind: String,
    pub position: i32,
    pub clustering_order: String,
}

impl ColumnMeta {
    pub fn is_primary(&self) -> bool {
        self.kind == PARTITION_KEY || self.kind == CLUSTERING_KEY
    }

    fn sort_key(&self) -> (u8, i32, &str) {
        let group = match self.kind.as_str() {
            PARTITION_KEY => 0,
            CLUSTERING_KEY => 1,
            _ => 2,
        };

        (group, self.position, &self.name)
    }

    fn description(&self) -> Option<String> {
        match self.kind.as_str() {
            PARTITION_KEY => Some("chave de partição".to_string()),
            CLUSTERING_KEY => Some(format!("clustering {}", self.clustering_order)),
            "static" => Some("static".to_string()),
            _ => None,
        }
    }
}

pub async fn server_version(session: &Session) -> Result<String, AppError> {
    let rows = system_rows(session, "SELECT release_version FROM system.local", &[]).await?;
    let version = rows.first().map(|row| text_at(row, 0)).unwrap_or_default();

    Ok(format!("Cassandra {version}"))
}

pub async fn list_objects(
    session: &Session,
    keyspace: &str,
) -> Result<Vec<SchemaObject>, AppError> {
    let sources = [
        (TABLES_CQL, ObjectKind::Table),
        (VIEWS_CQL, ObjectKind::View),
        (FUNCTIONS_CQL, ObjectKind::Function),
        (ALL_TRIGGERS_CQL, ObjectKind::Trigger),
    ];
    let mut objects = Vec::new();

    for (cql, kind) in sources {
        let rows = system_rows(session, cql, &[keyspace]).await?;
        let mut names: Vec<String> = rows.iter().map(|row| text_at(row, 0)).collect();
        names.sort_unstable();
        names.dedup();
        objects.extend(names.into_iter().map(|name| SchemaObject { name, kind }));
    }

    Ok(objects)
}

pub async fn load_columns(
    session: &Session,
    keyspace: &str,
    table: &str,
) -> Result<Vec<ColumnMeta>, AppError> {
    let rows = system_rows(session, COLUMNS_CQL, &[keyspace, table]).await?;
    let mut columns: Vec<ColumnMeta> = rows.iter().map(column_meta).collect();
    let has_columns = !columns.is_empty();

    if !has_columns {
        return Err(table_not_found(keyspace, table));
    }

    columns.sort_by(|a, b| a.sort_key().cmp(&b.sort_key()));

    Ok(columns)
}

pub fn find_column<'a>(columns: &'a [ColumnMeta], name: &str) -> Result<&'a ColumnMeta, AppError> {
    columns
        .iter()
        .find(|column| column.name == name)
        .ok_or_else(|| unknown_column(name))
}

pub async fn describe_table(
    session: &Session,
    keyspace: &str,
    table: &str,
) -> Result<TableStructure, AppError> {
    let metadata = load_columns(session, keyspace, table).await?;
    let index_rows = system_rows(session, INDEXES_CQL, &[keyspace, table]).await?;
    let trigger_rows = system_rows(session, TABLE_TRIGGERS_CQL, &[keyspace, table]).await?;

    let primary = IndexInfo {
        name: "PRIMARY".to_string(),
        definition: primary_key_definition(&metadata),
        is_unique: true,
        is_primary: true,
    };
    let secondary = index_rows
        .iter()
        .map(|row| index_info(row, keyspace, table));
    let indexes = std::iter::once(primary).chain(secondary).collect();
    let triggers = trigger_rows
        .iter()
        .map(|row| trigger_info(row, keyspace, table))
        .collect();
    let columns = metadata.into_iter().map(column_info).collect();

    Ok(TableStructure {
        columns,
        indexes,
        relations: Vec::new(),
        triggers,
    })
}

pub async fn get_table_ddl(
    session: &Session,
    keyspace: &str,
    table: &str,
) -> Result<String, AppError> {
    let is_view = !system_rows(session, VIEW_CQL, &[keyspace, table])
        .await?
        .is_empty();
    let target = if is_view {
        "MATERIALIZED VIEW"
    } else {
        "TABLE"
    };
    let cql = format!("DESCRIBE {target} {}", QUOTE.qualified(keyspace, table));
    let result = session
        .query_unpaged(system_statement(cql), &[])
        .await
        .map_err(query_error)?;
    let (columns, rows) = read_rows(result)?;
    let index = columns
        .iter()
        .position(|column| column.name == "create_statement");
    let statements: Vec<String> = index
        .map(|index| rows.iter().map(|row| text_at(row, index)).collect())
        .unwrap_or_default();

    Ok(statements.join("\n\n"))
}

pub async fn get_diagram(
    session: &Session,
    keyspace: &str,
    table: &str,
) -> Result<Diagram, AppError> {
    let columns = load_columns(session, keyspace, table)
        .await?
        .into_iter()
        .map(|column| DiagramColumn {
            is_primary: column.is_primary(),
            is_foreign: false,
            name: column.name,
            type_name: column.type_name,
        })
        .collect();

    Ok(Diagram {
        focus_table: table.to_string(),
        tables: vec![DiagramTable {
            name: table.to_string(),
            columns,
        }],
        relations: Vec::new(),
    })
}

fn column_meta(row: &Row) -> ColumnMeta {
    ColumnMeta {
        name: text_at(row, 0),
        type_name: text_at(row, 1),
        kind: text_at(row, 2),
        position: row
            .columns
            .get(3)
            .and_then(|value| value.as_ref()?.as_int())
            .unwrap_or(0),
        clustering_order: text_at(row, 4),
    }
}

fn column_info(column: ColumnMeta) -> ColumnInfo {
    ColumnInfo {
        is_primary: column.is_primary(),
        is_nullable: !column.is_primary(),
        comment: column.description(),
        default_value: None,
        name: column.name,
        type_name: column.type_name,
    }
}

fn index_info(row: &Row, keyspace: &str, table: &str) -> IndexInfo {
    let name = text_at(row, 0);
    let target = options_at(row, 1).remove("target").unwrap_or_default();

    IndexInfo {
        definition: format!(
            "CREATE INDEX {} ON {} ({target})",
            QUOTE.identifier(&name),
            QUOTE.qualified(keyspace, table)
        ),
        name,
        is_unique: false,
        is_primary: false,
    }
}

fn trigger_info(row: &Row, keyspace: &str, table: &str) -> TriggerInfo {
    let name = text_at(row, 0);
    let class = options_at(row, 1).remove("class").unwrap_or_default();

    TriggerInfo {
        definition: format!(
            "CREATE TRIGGER {} ON {} USING '{class}'",
            QUOTE.identifier(&name),
            QUOTE.qualified(keyspace, table)
        ),
        name,
    }
}

fn primary_key_definition(columns: &[ColumnMeta]) -> String {
    let names_of = |kind: &str| {
        columns
            .iter()
            .filter(|column| column.kind == kind)
            .map(|column| column.name.as_str())
            .collect::<Vec<_>>()
    };
    let partition = names_of(PARTITION_KEY).join(", ");
    let clustering = names_of(CLUSTERING_KEY);
    let mut parts = vec![format!("({partition})")];
    parts.extend(clustering.into_iter().map(str::to_string));

    format!("PRIMARY KEY ({})", parts.join(", "))
}

#[cfg(test)]
pub fn column(name: &str, kind: &str, position: i32) -> ColumnMeta {
    ColumnMeta {
        name: name.to_string(),
        type_name: "int".to_string(),
        kind: kind.to_string(),
        position,
        clustering_order: "asc".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn describes_the_primary_key() {
        let columns = [
            column("tenant", PARTITION_KEY, 0),
            column("day", PARTITION_KEY, 1),
            column("at", CLUSTERING_KEY, 0),
            column("note", "regular", -1),
        ];

        assert_eq!(
            primary_key_definition(&columns),
            "PRIMARY KEY ((tenant, day), at)"
        );
    }
}
