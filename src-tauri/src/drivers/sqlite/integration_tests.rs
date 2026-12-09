use serde_json::{json, Value};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;

use super::*;
use crate::models::{ColumnValue, FilterOperator, KeyValue, ObjectKind, SshSettings};

const SCHEMA: &str = "main";

const SEED: [&str; 7] = [
    "create table owners (id integer primary key, name text not null)",
    "create table pets (id integer primary key, name text, age integer, \
     owner_id integer references owners(id))",
    "create index pets_name on pets (name)",
    "create view pet_names as select name from pets",
    "create trigger pets_ai after insert on pets begin select 1; end",
    "insert into owners values (1, 'Ana'), (2, 'Bia')",
    "insert into pets values (1, 'Rex', 3, 1), (2, 'Mel', null, 2), (3, 'Bob', 5, 1)",
];

async fn seed(pool: &SqlitePool) {
    for statement in SEED {
        sqlx::query(statement).execute(pool).await.unwrap();
    }
}

async fn memory_driver() -> SqliteDriver {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    seed(&pool).await;

    SqliteDriver {
        pool,
        file_path: String::new(),
    }
}

fn params(path: &str, is_read_only: bool) -> ConnectionParams {
    ConnectionParams {
        engine: "sqlite".to_string(),
        ssh: SshSettings::default(),
        cassandra: Default::default(),
        ssh_secret: String::new(),
        host: String::new(),
        port: 0,
        user: String::new(),
        password: String::new(),
        database: path.to_string(),
        is_ssl_enabled: false,
        should_reject_unauthorized: false,
        is_read_only,
    }
}

fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
    TableFilter {
        column: column.to_string(),
        operator,
        value: value.to_string(),
    }
}

fn id_key(value: &str) -> Vec<KeyValue> {
    vec![KeyValue {
        column: "id".to_string(),
        value: value.to_string(),
    }]
}

#[tokio::test]
async fn lists_objects_and_describes_a_table() {
    let driver = memory_driver().await;
    let objects = driver.list_objects(SCHEMA).await.unwrap();
    let has = |name: &str, kind: ObjectKind| {
        objects
            .iter()
            .any(|object| object.name == name && object.kind == kind)
    };

    assert!(has("pets", ObjectKind::Table));
    assert!(has("pet_names", ObjectKind::View));
    assert!(has("pets_ai", ObjectKind::Trigger));

    let structure = driver.describe_table(SCHEMA, "pets").await.unwrap();

    assert_eq!(structure.columns.len(), 4);
    assert!(structure.columns[0].is_primary);
    assert!(structure
        .indexes
        .iter()
        .any(|index| index.name == "pets_name"));
    assert!(structure.indexes.iter().any(|index| index.is_primary));
    assert_eq!(structure.triggers.len(), 1);
    assert_eq!(structure.relations.len(), 1);
    assert_eq!(structure.relations[0].to_table, "owners");
    assert_eq!(structure.relations[0].to_column, "id");

    let ddl = driver.get_table_ddl(SCHEMA, "pets").await.unwrap();
    let lowered_ddl = ddl.to_lowercase();
    assert!(lowered_ddl.contains("create table pets") && lowered_ddl.contains("pets_name"));

    let diagram = driver.get_diagram(SCHEMA, "pets").await.unwrap();
    assert_eq!(diagram.tables.len(), 2);
    assert_eq!(diagram.relations.len(), 1);
}

#[tokio::test]
async fn pages_sorts_filters_and_counts_rows() {
    let driver = memory_driver().await;
    let sort = TableSort {
        column: "id".to_string(),
        is_descending: true,
    };
    let page = driver
        .fetch_table_rows(SCHEMA, "pets", None, Some(&sort), 2, 0)
        .await
        .unwrap();

    assert_eq!(page.rows.len(), 2);
    assert!(page.has_more);
    assert_eq!(page.rows[0][1], json!("Bob"));

    let no_age = filter("age", FilterOperator::IsNull, "");
    assert_eq!(
        driver
            .count_rows(SCHEMA, "pets", Some(&no_age))
            .await
            .unwrap(),
        1
    );

    let by_name = filter("name", FilterOperator::Ilike, "r%");
    let found = driver
        .fetch_table_rows(SCHEMA, "pets", Some(&by_name), None, 10, 0)
        .await
        .unwrap();
    assert_eq!(found.rows.len(), 1);
}

#[tokio::test]
async fn runs_queries_with_typed_values() {
    let driver = memory_driver().await;
    let result = driver
        .execute_query("select id, name, age from pets order by id", 10)
        .await
        .unwrap();

    assert_eq!(result.rows[0][0], json!(1));
    assert_eq!(result.rows[0][1], json!("Rex"));
    assert_eq!(result.rows[1][2], Value::Null);

    let empty = driver
        .execute_query("select id, name from pets where id = 99", 10)
        .await
        .unwrap();
    assert!(empty.rows.is_empty());
    assert_eq!(empty.columns.len(), 2);
}

#[tokio::test]
async fn inserts_updates_and_deletes_rows_by_primary_key() {
    let driver = memory_driver().await;
    let change = RowChange {
        key: id_key("1"),
        column: "age".to_string(),
        value: Some("9".to_string()),
    };
    let insert = RowInsert {
        values: vec![
            ColumnValue {
                column: "id".to_string(),
                value: Some("4".to_string()),
            },
            ColumnValue {
                column: "name".to_string(),
                value: Some("Zeca".to_string()),
            },
        ],
    };

    let applied = driver
        .apply_changes(SCHEMA, "pets", &[change], &[insert])
        .await
        .unwrap();
    assert_eq!(applied, 2);
    assert_eq!(driver.count_rows(SCHEMA, "pets", None).await.unwrap(), 4);

    let deleted = driver
        .delete_rows(SCHEMA, "pets", &[RowKey { key: id_key("4") }])
        .await
        .unwrap();
    assert_eq!(deleted, 1);

    let missing = driver
        .delete_rows(SCHEMA, "pets", &[RowKey { key: id_key("99") }])
        .await;
    assert!(missing.is_err());
}

#[tokio::test]
async fn opens_a_real_file_and_respects_read_only() {
    let path = std::env::temp_dir().join(format!("lume_sqlite_{}.db", uuid::Uuid::new_v4()));
    let path_text = path.to_string_lossy().to_string();
    let options = SqliteConnectOptions::new()
        .filename(&path)
        .create_if_missing(true);
    let file_pool = SqlitePool::connect_with(options).await.unwrap();
    seed(&file_pool).await;
    file_pool.close().await;

    let missing = SqliteDriver::connect(&params("nao_existe.db", false)).await;
    assert!(missing.is_err());

    let driver = SqliteDriver::connect(&params(&path_text, false))
        .await
        .unwrap();
    assert!(driver.server_version().await.unwrap().starts_with("SQLite"));
    assert!(driver.database_size().await.unwrap() > 0);
    let written = driver
        .execute_query("insert into owners values (3, 'Caio')", 10)
        .await
        .unwrap();
    assert_eq!(written.affected_rows, 1);
    driver.close().await;

    let read_only = SqliteDriver::connect(&params(&path_text, true))
        .await
        .unwrap();
    let rows = read_only
        .execute_query("select * from owners", 10)
        .await
        .unwrap();
    assert_eq!(rows.rows.len(), 3);
    let blocked = read_only
        .execute_query("insert into owners values (4, 'Duda')", 10)
        .await;
    assert!(blocked.is_err());
    read_only.close().await;

    let _ = std::fs::remove_file(&path);
}
