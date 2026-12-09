use mongodb::bson::Document;
use serde_json::{json, Value};

use super::*;
use crate::models::{ColumnValue, FilterOperator, KeyValue, SshSettings};

const DATABASE: &str = "lume_test";
const COLLECTION: &str = "pets";

async fn connect_to_test_server() -> Option<MongoDriver> {
    let password = std::env::var("LUME_MONGO_TEST_PASSWORD").ok()?;
    let params = ConnectionParams {
        engine: "mongodb".to_string(),
        ssh: SshSettings::default(),
        cassandra: Default::default(),
        ssh_secret: String::new(),
        host: "127.0.0.1".to_string(),
        port: 27018,
        user: "admin".to_string(),
        password,
        database: DATABASE.to_string(),
        is_ssl_enabled: false,
        should_reject_unauthorized: false,
        is_read_only: false,
    };

    Some(MongoDriver::connect(&params).await.unwrap())
}

fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
    TableFilter {
        column: column.to_string(),
        operator,
        value: value.to_string(),
    }
}

fn id_key(id: &str) -> Vec<KeyValue> {
    vec![KeyValue {
        column: "_id".to_string(),
        value: id.to_string(),
    }]
}

#[tokio::test]
async fn reads_and_queries_a_real_server() {
    let Some(driver) = connect_to_test_server().await else {
        return;
    };
    let collection = driver.database(DATABASE).collection::<Document>(COLLECTION);
    collection.drop().await.unwrap();

    assert!(driver
        .server_version()
        .await
        .unwrap()
        .starts_with("MongoDB"));

    let inserted = driver
        .execute_query(
            "db.pets.insertMany([{\"name\": \"Rex\", \"age\": 3, \"tags\": [\"a\"]}, \
             {\"name\": \"Mel\", \"owner\": {\"city\": \"SP\"}}, {\"name\": \"Bob\", \"age\": 5}])",
            100,
        )
        .await
        .unwrap();
    assert_eq!(inserted.affected_rows, 3);

    let objects = driver.list_objects(DATABASE).await.unwrap();
    assert!(objects.iter().any(|object| object.name == COLLECTION));

    let sort = TableSort {
        column: "name".to_string(),
        is_descending: false,
    };
    let page = driver
        .fetch_table_rows(DATABASE, COLLECTION, None, Some(&sort), 2, 0)
        .await
        .unwrap();
    let names: Vec<&str> = page
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .collect();
    assert_eq!(names[0], "_id");
    assert!(names.contains(&"owner") && names.contains(&"tags"));
    assert_eq!(page.rows.len(), 2);
    assert!(page.has_more);
    assert_eq!(page.rows[0][1], json!("Bob"));

    let count = |operator, column: &str, value: &str| {
        let table_filter = filter(column, operator, value);
        let driver = &driver;

        async move {
            driver
                .count_rows(DATABASE, COLLECTION, Some(&table_filter))
                .await
                .unwrap()
        }
    };
    assert_eq!(count(FilterOperator::Equals, "age", "3").await, 1);
    assert_eq!(count(FilterOperator::IsNull, "age", "").await, 1);
    assert_eq!(count(FilterOperator::Ilike, "name", "r%").await, 1);

    let found = driver
        .execute_query(
            "db.pets.find({\"age\": {\"$gte\": 3}}).sort({\"age\": -1}).limit(1)",
            100,
        )
        .await
        .unwrap();
    let name_index = found
        .columns
        .iter()
        .position(|column| column.name == "name")
        .unwrap();
    assert_eq!(found.rows.len(), 1);
    assert_eq!(found.rows[0][name_index], json!("Bob"));

    let counted = driver
        .execute_query("db.pets.countDocuments({})", 100)
        .await
        .unwrap();
    assert_eq!(counted.rows[0][0], json!(3));

    let aggregated = driver
        .execute_query(
            "db.pets.aggregate([{\"$group\": {\"_id\": null, \"total\": {\"$sum\": \"$age\"}}}])",
            100,
        )
        .await
        .unwrap();
    assert_eq!(aggregated.rows.len(), 1);

    let raw = driver.execute_query("{\"ping\": 1}", 100).await.unwrap();
    assert_eq!(raw.rows.len(), 1);

    let structure = driver.describe_table(DATABASE, COLLECTION).await.unwrap();
    assert!(structure.columns[0].is_primary);
    assert!(structure.indexes.iter().any(|index| index.is_primary));
    let ddl = driver.get_table_ddl(DATABASE, COLLECTION).await.unwrap();
    assert!(ddl.contains("createCollection"));
    let diagram = driver.get_diagram(DATABASE, COLLECTION).await.unwrap();
    assert_eq!(diagram.tables.len(), 1);

    assert!(driver.database_size().await.unwrap() > 0);
    assert!(driver
        .execute_query("db.pets.find({age: 1})", 100)
        .await
        .is_err());

    collection.drop().await.unwrap();
    driver.close().await;
}

#[tokio::test]
async fn inserts_updates_and_deletes_documents_by_id() {
    let Some(driver) = connect_to_test_server().await else {
        return;
    };
    let collection = driver
        .database(DATABASE)
        .collection::<Document>("pets_edit");
    collection.drop().await.unwrap();

    let insert = RowInsert {
        values: vec![
            ColumnValue {
                column: "name".to_string(),
                value: Some("Rex".to_string()),
            },
            ColumnValue {
                column: "age".to_string(),
                value: Some("3".to_string()),
            },
            ColumnValue {
                column: "note".to_string(),
                value: Some(String::new()),
            },
        ],
    };
    let applied = driver
        .apply_changes(DATABASE, "pets_edit", &[], &[insert])
        .await
        .unwrap();
    assert_eq!(applied, 1);

    let page = driver
        .fetch_table_rows(DATABASE, "pets_edit", None, None, 10, 0)
        .await
        .unwrap();
    let names: Vec<&str> = page
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .collect();
    assert!(!names.contains(&"note"));

    let id = match &page.rows[0][0] {
        Value::String(id) => id.clone(),
        other => panic!("unexpected id {other}"),
    };
    let change = RowChange {
        key: id_key(&id),
        column: "age".to_string(),
        value: Some("9".to_string()),
    };
    driver
        .apply_changes(DATABASE, "pets_edit", &[change], &[])
        .await
        .unwrap();

    let nine = filter("age", FilterOperator::GreaterThanOrEqual, "9");
    assert_eq!(
        driver
            .count_rows(DATABASE, "pets_edit", Some(&nine))
            .await
            .unwrap(),
        1
    );

    let deleted = driver
        .delete_rows(DATABASE, "pets_edit", &[RowKey { key: id_key(&id) }])
        .await
        .unwrap();
    assert_eq!(deleted, 1);
    assert_eq!(
        driver
            .count_rows(DATABASE, "pets_edit", None)
            .await
            .unwrap(),
        0
    );

    collection.drop().await.unwrap();
    driver.close().await;
}
