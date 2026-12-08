use serde_json::{json, Value};

use super::*;
use crate::models::{ColumnValue, FilterOperator, KeyValue, ObjectKind, SshSettings};

fn params(password: &str, keyspace: &str) -> ConnectionParams {
    ConnectionParams {
        engine: "cassandra".to_string(),
        ssh: SshSettings::default(),
        cassandra: Default::default(),
        ssh_secret: String::new(),
        host: "localhost".to_string(),
        port: 9042,
        user: "cassandra".to_string(),
        password: password.to_string(),
        database: keyspace.to_string(),
        is_ssl_enabled: false,
        should_reject_unauthorized: false,
        is_read_only: false,
    }
}

fn test_password() -> Option<String> {
    std::env::var("LUME_CASSANDRA_TEST_PASSWORD").ok()
}

async fn run(driver: &CassandraDriver, cql: &str) -> QueryResult {
    driver
        .execute_query(cql, 1000)
        .await
        .unwrap_or_else(|error| panic!("{cql}: {error}"))
}

async fn prepare_keyspace(keyspace: &str, statements: &[&str]) -> Option<CassandraDriver> {
    let password = test_password()?;
    let admin = CassandraDriver::connect(&params(&password, ""))
        .await
        .unwrap();
    run(&admin, &format!("DROP KEYSPACE IF EXISTS {keyspace}")).await;
    run(
        &admin,
        &format!(
            "CREATE KEYSPACE {keyspace} WITH replication = \
            {{'class': 'SimpleStrategy', 'replication_factor': 1}}"
        ),
    )
    .await;
    let driver = CassandraDriver::connect(&params(&password, keyspace))
        .await
        .unwrap();

    for statement in statements {
        run(&driver, statement).await;
    }

    Some(driver)
}

fn pairs(values: &[(&str, &str)]) -> Vec<KeyValue> {
    values
        .iter()
        .map(|(column, value)| KeyValue {
            column: column.to_string(),
            value: value.to_string(),
        })
        .collect()
}

fn insert(values: &[(&str, &str)]) -> RowInsert {
    RowInsert {
        values: values
            .iter()
            .map(|(column, value)| ColumnValue {
                column: column.to_string(),
                value: Some(value.to_string()),
            })
            .collect(),
    }
}

fn change(key: &[(&str, &str)], column: &str, value: Option<&str>) -> RowChange {
    RowChange {
        key: pairs(key),
        column: column.to_string(),
        value: value.map(str::to_string),
    }
}

fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
    TableFilter {
        column: column.to_string(),
        operator,
        value: value.to_string(),
    }
}

fn cell<'a>(result: &'a QueryResult, row: usize, column: &str) -> &'a Value {
    let index = result
        .columns
        .iter()
        .position(|item| item.name == column)
        .unwrap();
    &result.rows[row][index]
}

#[tokio::test]
async fn stays_on_a_remote_node_that_advertises_localhost() {
    let Ok(host) = std::env::var("LUME_CASSANDRA_LOOPBACK_HOST") else {
        return;
    };
    let mut remote = params("", "");
    remote.host = host;
    remote.user = String::new();

    let driver = CassandraDriver::connect(&remote).await.unwrap();
    let local = run(&driver, "SELECT cluster_name FROM system.local").await;
    assert_eq!(local.rows[0][0], json!("lume-remote"));

    remote.is_ssl_enabled = true;
    let message = CassandraDriver::connect(&remote)
        .await
        .err()
        .unwrap()
        .to_string();
    assert!(message.contains("não usa TLS"), "{message}");
}

#[tokio::test]
async fn connects_with_credentials_and_tls() {
    let Some(password) = test_password() else {
        return;
    };

    let driver = CassandraDriver::connect(&params(&password, ""))
        .await
        .unwrap();
    let version = driver.server_version().await.unwrap();
    println!("version: {version}");
    assert!(version.starts_with("Cassandra 5"));

    let wrong = CassandraDriver::connect(&params("errada", "")).await;
    let message = wrong.err().unwrap().to_string();
    assert!(message.contains("usuário ou senha"), "{message}");
    let mut anonymous = params(&password, "");
    anonymous.user = String::new();
    let refused = CassandraDriver::connect(&anonymous).await.err().unwrap();
    assert!(
        refused.to_string().contains("usuário ou senha"),
        "{refused}"
    );
    assert!(CassandraDriver::connect(&params(&password, "nao_existe"))
        .await
        .is_err());

    let mut encrypted = params(&password, "");
    encrypted.is_ssl_enabled = true;
    let driver = CassandraDriver::connect(&encrypted).await.unwrap();
    assert!(driver.server_version().await.is_ok());
    let clients = run(&driver, "SELECT * FROM system_views.clients").await;
    let has_encrypted_client =
        (0..clients.rows.len()).any(|row| cell(&clients, row, "ssl_enabled") == &json!(true));
    assert!(has_encrypted_client);

    encrypted.should_reject_unauthorized = true;
    let rejected = CassandraDriver::connect(&encrypted).await;
    let message = rejected.err().unwrap().to_string();
    assert!(message.contains("certificado TLS"), "{message}");
}

#[tokio::test]
async fn inserts_reads_updates_and_deletes_every_type() {
    let Some(driver) = prepare_keyspace(
        "lume_types",
        &[
            "CREATE TYPE address (street text, number int)",
            "CREATE TABLE everything (id int, at timestamp, name text, a ascii, flag boolean, \
            tiny tinyint, small smallint, big bigint, f float, d double, dec decimal, \
            vi varint, u uuid, tu timeuuid, ip inet, raw blob, day date, clock time, \
            dur duration, tags set<text>, nums list<int>, attrs map<text, int>, \
            home frozen<address>, pair tuple<int, text>, vec vector<float, 2>, \
            PRIMARY KEY (id, at))",
        ],
    )
    .await
    else {
        return;
    };
    let keyspace = "lume_types";
    let values = [
        ("id", "1"),
        ("at", "2026-12-07 10:30:00.123"),
        ("name", "Ana 'aspas' ção"),
        ("a", "abc"),
        ("flag", "true"),
        ("tiny", "-5"),
        ("small", "300"),
        ("big", "9223372036854775807"),
        ("f", "1.5"),
        ("d", "2.25"),
        ("dec", "12345.6789"),
        ("vi", "123456789012345678901234567890"),
        ("u", "550e8400-e29b-41d4-a716-446655440000"),
        ("tu", "8e14e760-b2a1-11ee-a506-0242ac120002"),
        ("ip", "192.168.0.1"),
        ("raw", "0x0102ff"),
        ("day", "2026-12-07"),
        ("clock", "23:59:59.999"),
        ("dur", "1mo2d3000000000ns"),
        ("tags", r#"["a","b"]"#),
        ("nums", "[3,1,2]"),
        ("attrs", r#"{"x":1}"#),
        ("home", r#"{"street":"Rua A","number":10}"#),
        ("pair", r#"[7,"sete"]"#),
        ("vec", "[0.5,1.5]"),
    ];

    let applied = driver
        .apply_changes(keyspace, "everything", &[], &[insert(&values)])
        .await
        .unwrap();
    assert_eq!(applied, 1);

    let page = driver
        .fetch_table_rows(keyspace, "everything", None, None, 10, 0)
        .await
        .unwrap();
    assert_eq!(page.rows.len(), 1);
    assert_eq!(page.columns[0].name, "id");
    assert_eq!(page.columns[1].name, "at");

    for (column, text) in values {
        let shown = match cell(&page, 0, column) {
            Value::String(value) => value.clone(),
            other => other.to_string(),
        };
        let expected: Value = serde_json::from_str(text).unwrap_or_else(|_| json!(text));
        let actual: Value = serde_json::from_str(&shown).unwrap_or_else(|_| json!(shown));
        assert_eq!(actual, expected, "column {column}");
    }

    let key = [("id", "1"), ("at", "2026-12-07 10:30:00.123")];
    let duplicated = driver
        .apply_changes(keyspace, "everything", &[], &[insert(&values)])
        .await;
    assert!(duplicated.unwrap_err().to_string().contains("Já existe"));

    let updates: Vec<RowChange> = values
        .iter()
        .filter(|(column, _)| !["id", "at"].contains(column))
        .map(|(column, value)| change(&key, column, Some(value)))
        .collect();
    assert_eq!(
        driver
            .apply_changes(keyspace, "everything", &updates, &[])
            .await
            .unwrap(),
        23
    );

    driver
        .apply_changes(
            keyspace,
            "everything",
            &[
                change(&key, "name", Some("Bia")),
                change(&key, "small", None),
                change(&key, "tiny", Some("")),
            ],
            &[],
        )
        .await
        .unwrap();
    let updated = run(&driver, "SELECT * FROM everything").await;
    assert_eq!(cell(&updated, 0, "name"), &json!("Bia"));
    assert_eq!(cell(&updated, 0, "small"), &Value::Null);
    assert_eq!(cell(&updated, 0, "tiny"), &Value::Null);

    let invalid = driver
        .apply_changes(
            keyspace,
            "everything",
            &[
                change(&key, "name", Some("não grava")),
                change(&key, "flag", Some("talvez")),
            ],
            &[],
        )
        .await;
    assert!(invalid.is_err());
    let untouched = run(&driver, "SELECT name FROM everything").await;
    assert_eq!(cell(&untouched, 0, "name"), &json!("Bia"));

    let missing = [("id", "99"), ("at", "2026-12-07 10:30:00.123")];
    let ghost = driver
        .apply_changes(
            keyspace,
            "everything",
            &[change(&missing, "name", Some("x"))],
            &[],
        )
        .await;
    assert!(ghost
        .unwrap_err()
        .to_string()
        .contains("não foi encontrada"));

    let partial = driver
        .apply_changes(
            keyspace,
            "everything",
            &[
                change(&key, "name", Some("Caio")),
                change(&missing, "name", Some("x")),
            ],
            &[],
        )
        .await;
    assert!(partial
        .unwrap_err()
        .to_string()
        .contains("já foram gravadas"));

    let half_key = [RowKey {
        key: pairs(&[("id", "1")]),
    }];
    assert!(driver
        .delete_rows(keyspace, "everything", &half_key)
        .await
        .is_err());
    let full_key = [RowKey { key: pairs(&key) }];
    assert_eq!(
        driver
            .delete_rows(keyspace, "everything", &full_key)
            .await
            .unwrap(),
        1
    );
    assert!(driver
        .delete_rows(keyspace, "everything", &full_key)
        .await
        .is_err());
    assert_eq!(
        driver
            .count_rows(keyspace, "everything", None)
            .await
            .unwrap(),
        0
    );
}

#[tokio::test]
async fn pages_filters_describes_and_runs_queries() {
    let Some(driver) = prepare_keyspace(
        "lume_shop",
        &[
            "CREATE TABLE \"Products\" (id int PRIMARY KEY, name text, price int)",
            "CREATE INDEX by_name ON \"Products\" (name)",
            "CREATE MATERIALIZED VIEW by_price AS SELECT * FROM \"Products\" \
            WHERE price IS NOT NULL AND id IS NOT NULL PRIMARY KEY (price, id)",
            "CREATE FUNCTION double_it(x int) CALLED ON NULL INPUT RETURNS int \
            LANGUAGE java AS 'return x == null ? null : x * 2;'",
            "CREATE TABLE hits (page text PRIMARY KEY, total counter)",
            "UPDATE hits SET total = total + 1 WHERE page = 'home'",
        ],
    )
    .await
    else {
        return;
    };
    let keyspace = "lume_shop";
    let inserts: Vec<RowInsert> = (1..=250)
        .map(|id| {
            let id = id.to_string();
            insert(&[("id", &id), ("name", "item"), ("price", &id)])
        })
        .collect();
    driver
        .apply_changes(keyspace, "Products", &[], &inserts)
        .await
        .unwrap();

    let objects = driver.list_objects(keyspace).await.unwrap();
    let has = |name: &str, kind: ObjectKind| {
        objects
            .iter()
            .any(|object| object.name == name && object.kind == kind)
    };
    assert!(has("Products", ObjectKind::Table));
    assert!(has("by_price", ObjectKind::View));
    assert!(has("double_it", ObjectKind::Function));

    let mut seen = std::collections::BTreeSet::new();

    for (offset, expected, has_more) in [(0, 100, true), (100, 100, true), (200, 50, false)] {
        let page = driver
            .fetch_table_rows(keyspace, "Products", None, None, 100, offset)
            .await
            .unwrap();
        assert_eq!((page.rows.len(), page.has_more), (expected, has_more));
        seen.extend(page.rows.iter().map(|row| row[0].to_string()));
    }
    assert_eq!(seen.len(), 250);
    assert_eq!(
        driver.count_rows(keyspace, "Products", None).await.unwrap(),
        250
    );

    for (column, operator, value, expected) in [
        ("id", FilterOperator::Equals, "7", 1),
        ("id", FilterOperator::In, "1, 2, 3", 3),
        ("price", FilterOperator::GreaterThan, "240", 10),
        ("price", FilterOperator::LessThanOrEqual, "5", 5),
        ("name", FilterOperator::Equals, "item", 250),
        ("price", FilterOperator::In, "1,2", 2),
    ] {
        let applied = filter(column, operator, value);
        let total = driver
            .count_rows(keyspace, "Products", Some(&applied))
            .await
            .unwrap_or_else(|error| panic!("{column} {operator:?}: {error}"));
        assert_eq!(total, expected, "{column} {operator:?} {value}");
    }

    let like = filter("name", FilterOperator::Like, "it%");
    let unsupported_like = driver.count_rows(keyspace, "Products", Some(&like)).await;
    println!("like without SASI: {unsupported_like:?}");

    let limited = driver
        .execute_query("SELECT * FROM \"Products\";", 30)
        .await
        .unwrap();
    assert_eq!((limited.rows.len(), limited.has_more), (30, true));
    let everything = run(&driver, "SELECT * FROM \"Products\"").await;
    assert_eq!((everything.rows.len(), everything.has_more), (250, false));
    let empty = run(&driver, "SELECT id, name FROM \"Products\" WHERE id = -1").await;
    assert!(empty.rows.is_empty());
    assert_eq!(empty.columns.len(), 2);
    let functions = run(
        &driver,
        "SELECT double_it(price) FROM \"Products\" WHERE id = 4",
    )
    .await;
    assert_eq!(functions.rows[0][0], json!(8));
    run(
        &driver,
        "INSERT INTO \"Products\" (id, name) VALUES (999, 'cql')",
    )
    .await;
    run(
        &driver,
        "UPDATE \"Products\" SET name = 'novo' WHERE id = 999",
    )
    .await;
    run(&driver, "DELETE FROM \"Products\" WHERE id = 999").await;
    assert!(!run(&driver, "DESCRIBE TABLES").await.rows.is_empty());
    let broken = driver.execute_query("SELECT * FROM nada", 10).await;
    println!("missing table: {}", broken.unwrap_err());
    run(&driver, "USE system").await;
    assert_eq!(run(&driver, "SELECT * FROM local").await.rows.len(), 1);

    let structure = driver.describe_table(keyspace, "Products").await.unwrap();
    assert!(structure.columns[0].is_primary);
    assert!(structure.indexes.iter().any(|index| index.is_primary));
    assert!(structure
        .indexes
        .iter()
        .any(|index| index.name == "by_name"));
    let ddl = driver.get_table_ddl(keyspace, "Products").await.unwrap();
    assert!(
        ddl.starts_with("CREATE TABLE lume_shop.\"Products\""),
        "{ddl}"
    );
    let view_ddl = driver.get_table_ddl(keyspace, "by_price").await.unwrap();
    assert!(
        view_ddl.starts_with("CREATE MATERIALIZED VIEW"),
        "{view_ddl}"
    );
    let diagram = driver.get_diagram(keyspace, "Products").await.unwrap();
    assert_eq!(diagram.tables.len(), 1);

    let counters = driver
        .fetch_table_rows(keyspace, "hits", None, None, 10, 0)
        .await
        .unwrap();
    assert_eq!(counters.rows[0][1], json!(1));
    let counter_edit = driver
        .apply_changes(
            keyspace,
            "hits",
            &[change(&[("page", "home")], "total", Some("9"))],
            &[],
        )
        .await;
    assert!(counter_edit.unwrap_err().to_string().contains("counter"));

    let mut read_only_params = params(&test_password().unwrap(), keyspace);
    read_only_params.is_read_only = true;
    let read_only = CassandraDriver::connect(&read_only_params).await.unwrap();
    assert!(read_only
        .execute_query("SELECT * FROM \"Products\"", 5)
        .await
        .is_ok());
    assert!(read_only
        .execute_query("TRUNCATE \"Products\"", 5)
        .await
        .is_err());
    assert!(read_only
        .apply_changes(keyspace, "Products", &[], &[insert(&[("id", "1000")])])
        .await
        .is_err());
    assert!(read_only
        .delete_rows(
            keyspace,
            "Products",
            &[RowKey {
                key: pairs(&[("id", "1")])
            }]
        )
        .await
        .is_err());
}
