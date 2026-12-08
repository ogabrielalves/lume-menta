use serde_json::{json, Value};

use super::*;
use crate::models::{FilterOperator, KeyValue, ObjectKind, SshSettings};

const SCHEMA: &str = "lumedb";

async fn connect_to_test_server() -> Option<MySqlDriver> {
    let password = std::env::var("LUME_MYSQL_TEST_PASSWORD").ok()?;
    let params = ConnectionParams {
        engine: "mysql".to_string(),
        ssh: SshSettings::default(),
        cassandra: Default::default(),
        ssh_secret: String::new(),
        host: "127.0.0.1".to_string(),
        port: 3307,
        user: "root".to_string(),
        password,
        database: SCHEMA.to_string(),
        is_ssl_enabled: false,
        should_reject_unauthorized: false,
        is_read_only: false,
    };

    Some(MySqlDriver::connect(&params).await.unwrap())
}

#[tokio::test]
async fn reads_metadata_and_values_from_a_real_server() {
    let Some(driver) = connect_to_test_server().await else {
        return;
    };

    let objects = driver.list_objects(SCHEMA).await.unwrap();
    let has = |name: &str, kind: ObjectKind| {
        objects
            .iter()
            .any(|object| object.name == name && object.kind == kind)
    };
    assert!(has("authors", ObjectKind::Table));
    assert!(has("book_titles", ObjectKind::View));
    assert!(has("double_it", ObjectKind::Function));
    assert!(has("books_bi", ObjectKind::Trigger));

    let result = driver
        .execute_query("select * from lumedb.authors order by id", 100)
        .await
        .unwrap();
    let ana = &result.rows[0];
    let types: Vec<&str> = result
        .columns
        .iter()
        .map(|column| column.type_name.as_str())
        .collect();
    println!("types: {types:?}");
    println!("ana: {ana:?}");
    assert_eq!(ana[1], json!("Ana"));
    assert_eq!(ana[4], json!(true));
    assert_eq!(ana[5], json!("12.50"));
    assert_eq!(ana[8], json!({"a": 1}));
    assert_eq!(ana[9], json!("0x0102ff"));
    assert_eq!(ana[10], json!(18446744073709551615u64));
    assert_eq!(ana[12], json!("b"));
    assert_eq!(result.rows[1][1], json!("Bruno"));
    assert_eq!(result.rows[1][2], Value::Null);

    let empty = driver
        .execute_query("select id, name from lumedb.authors where id < 0", 100)
        .await
        .unwrap();
    assert!(empty.rows.is_empty());
    assert_eq!(empty.columns.len(), 2);

    let shown = driver.execute_query("show tables", 100).await.unwrap();
    assert!(shown.rows.len() >= 2);
    let described = driver
        .execute_query("describe lumedb.authors", 100)
        .await
        .unwrap();
    assert!(!described.rows.is_empty());

    let version = driver.server_version().await.unwrap();
    assert!(version.starts_with("MySQL 8"));
    assert!(driver.database_size().await.unwrap() > 0);
}

#[tokio::test]
async fn pages_filters_and_describes_tables() {
    let Some(driver) = connect_to_test_server().await else {
        return;
    };

    let page = driver
        .fetch_table_rows(SCHEMA, "authors", None, None, 1, 0)
        .await
        .unwrap();
    assert_eq!(page.rows.len(), 1);
    assert!(page.has_more);
    assert_eq!(page.rows[0][9], json!("0x0102ff"));
    assert_eq!(page.rows[0][13], json!("5"));

    let like = TableFilter {
        column: "name".to_string(),
        operator: FilterOperator::Ilike,
        value: "AN%".to_string(),
    };
    assert_eq!(
        driver
            .count_rows(SCHEMA, "authors", Some(&like))
            .await
            .unwrap(),
        1
    );

    let in_list = TableFilter {
        column: "id".to_string(),
        operator: FilterOperator::In,
        value: "1, 2".to_string(),
    };
    assert_eq!(
        driver
            .count_rows(SCHEMA, "authors", Some(&in_list))
            .await
            .unwrap(),
        2
    );

    let sort = TableSort {
        column: "name".to_string(),
        is_descending: true,
    };
    let sorted = driver
        .fetch_table_rows(SCHEMA, "authors", None, Some(&sort), 10, 0)
        .await
        .unwrap();
    assert_eq!(sorted.rows[0][1], json!("Bruno"));

    let books = driver.describe_table(SCHEMA, "books").await.unwrap();
    assert_eq!(books.relations.len(), 1);
    assert_eq!(books.relations[0].to_table, "authors");
    assert!(books.indexes.iter().any(|index| index.is_primary));
    assert!(books.indexes.iter().any(|index| index.name == "idx_title"));
    assert_eq!(books.triggers[0].name, "books_bi");

    let authors = driver.describe_table(SCHEMA, "authors").await.unwrap();
    assert!(authors.columns[0].is_primary);
    assert!(!authors.columns[1].is_nullable);
    assert_eq!(authors.columns[1].type_name, "varchar(80)");

    let ddl = driver.get_table_ddl(SCHEMA, "books").await.unwrap();
    assert!(ddl.starts_with("CREATE TABLE"));

    let diagram = driver.get_diagram(SCHEMA, "books").await.unwrap();
    assert_eq!(diagram.tables.len(), 2);
    assert_eq!(diagram.relations.len(), 1);
}

#[tokio::test]
async fn updates_and_deletes_rows_by_primary_key() {
    let Some(driver) = connect_to_test_server().await else {
        return;
    };

    let key = vec![KeyValue {
        column: "id".to_string(),
        value: "3".to_string(),
    }];
    let change = |value: &str| RowChange {
        key: key.clone(),
        column: "title".to_string(),
        value: Some(value.to_string()),
    };

    assert_eq!(
        driver
            .apply_changes(SCHEMA, "books", &[change("Livro C2")], &[])
            .await
            .unwrap(),
        1
    );
    assert_eq!(
        driver
            .apply_changes(SCHEMA, "books", &[change("Livro C2")], &[])
            .await
            .unwrap(),
        1
    );
    assert_eq!(
        driver
            .apply_changes(SCHEMA, "books", &[change("Livro C")], &[])
            .await
            .unwrap(),
        1
    );

    let missing = vec![RowKey {
        key: vec![KeyValue {
            column: "id".to_string(),
            value: "999".to_string(),
        }],
    }];
    assert!(driver.delete_rows(SCHEMA, "books", &missing).await.is_err());
}
