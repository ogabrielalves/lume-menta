use std::{
    collections::BTreeSet,
    time::{Duration, Instant},
};

use async_trait::async_trait;
use futures_util::TryStreamExt;
use serde_json::{json, Value};
use sqlx::{
    mysql::{MySqlColumn, MySqlConnectOptions, MySqlPoolOptions, MySqlRow, MySqlSslMode},
    Column as _, ConnectOptions, Connection as _, Executor, MySql, MySqlPool, Row, TypeInfo,
};

use super::postgres::is_row_returning;
use super::DatabaseDriver;
use crate::error::AppError;
use crate::models::{
    Column, ColumnInfo, ConnectionParams, Diagram, DiagramColumn, DiagramTable, FilterOperator,
    IndexInfo, ObjectKind, QueryResult, Relation, RowChange, RowInsert, RowKey, SchemaObject,
    TableFilter, TableSort, TableStructure, TriggerInfo,
};

const MAX_CONNECTIONS: u32 = 5;
const ACQUIRE_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_DIAGRAM_NEIGHBORS: usize = 11;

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

const FIELDS_SQL: &str = "select cast(column_name as char), cast(data_type as char) \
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
type RelationRow = (String, String, String, String, String);

#[derive(Clone, Copy)]
enum RelationDirection {
    Outgoing,
    Incoming,
}

pub struct MySqlDriver {
    pool: MySqlPool,
}

impl MySqlDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let options = connect_options(params);
        let probe = tokio::time::timeout(ACQUIRE_TIMEOUT, options.connect()).await;

        let connection = match probe {
            Ok(Ok(connection)) => connection,
            Ok(Err(error)) => {
                tracing::error!(error = %error, "failed to open mysql connection");
                return Err(AppError::Connection(error.to_string()));
            }
            Err(_) => {
                tracing::error!("mysql connection timed out");
                return Err(AppError::Connection(format!(
                    "tempo esgotado ao tentar alcançar {}:{}. Verifique host, porta e firewall.",
                    params.host, params.port
                )));
            }
        };

        if let Err(error) = connection.close().await {
            tracing::warn!(error = %error, "failed to close probe connection");
        }

        let mut pool_options = MySqlPoolOptions::new()
            .max_connections(MAX_CONNECTIONS)
            .acquire_timeout(ACQUIRE_TIMEOUT);

        if params.is_read_only {
            pool_options = pool_options.after_connect(|connection, _| {
                Box::pin(async move {
                    connection
                        .execute("SET SESSION TRANSACTION READ ONLY")
                        .await?;
                    Ok(())
                })
            });
        }

        let pool = pool_options
            .connect_with(connect_options(params))
            .await
            .map_err(|error| AppError::Connection(error.to_string()))?;

        Ok(Self { pool })
    }

    async fn describe_columns(&self, sql: &str) -> Vec<Column> {
        let description = (&self.pool).describe(sql).await;

        match description {
            Ok(described) => to_model_columns(described.columns()),
            Err(_) => Vec::new(),
        }
    }
}

fn ssl_mode(params: &ConnectionParams) -> MySqlSslMode {
    let is_ssl_disabled = !params.is_ssl_enabled;

    if is_ssl_disabled {
        return MySqlSslMode::Preferred;
    }

    if params.should_reject_unauthorized {
        MySqlSslMode::VerifyCa
    } else {
        MySqlSslMode::Required
    }
}

fn connect_options(params: &ConnectionParams) -> MySqlConnectOptions {
    let mut options = MySqlConnectOptions::new()
        .host(&params.host)
        .port(params.port)
        .username(&params.user)
        .password(&params.password)
        .ssl_mode(ssl_mode(params));

    let has_database = !params.database.is_empty();

    if has_database {
        options = options.database(&params.database);
    }

    options
}

pub fn quote_identifier(identifier: &str) -> String {
    format!("`{}`", identifier.replace('`', "``"))
}

fn qualified_name(schema: &str, table: &str) -> String {
    format!("{}.{}", quote_identifier(schema), quote_identifier(table))
}

#[derive(Debug, PartialEq)]
struct FilterClause {
    sql: String,
    binds: Vec<String>,
}

type FilterQuery<'q> = sqlx::query::Query<'q, MySql, sqlx::mysql::MySqlArguments>;

fn bind_filter(query: FilterQuery<'_>, binds: Vec<String>) -> FilterQuery<'_> {
    binds
        .into_iter()
        .fold(query, |query, value| query.bind(value))
}

fn split_list_values(value: &str) -> Vec<String> {
    value
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
        .collect()
}

fn build_filter_clause(
    filter: Option<&TableFilter>,
    column_names: &[String],
) -> Result<FilterClause, AppError> {
    let empty = FilterClause {
        sql: String::new(),
        binds: Vec::new(),
    };

    let Some(filter) = filter else {
        return Ok(empty);
    };

    let has_column = !filter.column.is_empty();

    if !has_column {
        return Ok(empty);
    }

    let is_known_column = column_names.contains(&filter.column);

    if !is_known_column {
        return Err(AppError::InvalidInput(format!(
            "Coluna {} não existe.",
            filter.column
        )));
    }

    let quoted = quote_identifier(&filter.column);
    let as_text = format!("CAST({quoted} AS CHAR)");
    let text_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {as_text} {operator} ?"),
        binds: vec![filter.value.clone()],
    };
    let lowered_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE LOWER({as_text}) {operator} LOWER(?)"),
        binds: vec![filter.value.clone()],
    };
    let direct_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator} ?"),
        binds: vec![filter.value.clone()],
    };
    let null_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator}"),
        binds: Vec::new(),
    };

    let clause = match filter.operator {
        FilterOperator::Equals => text_clause("="),
        FilterOperator::NotEquals => text_clause("<>"),
        FilterOperator::Like => text_clause("LIKE"),
        FilterOperator::NotLike => text_clause("NOT LIKE"),
        FilterOperator::Ilike => lowered_clause("LIKE"),
        FilterOperator::NotIlike => lowered_clause("NOT LIKE"),
        FilterOperator::LessThan => direct_clause("<"),
        FilterOperator::LessThanOrEqual => direct_clause("<="),
        FilterOperator::GreaterThan => direct_clause(">"),
        FilterOperator::GreaterThanOrEqual => direct_clause(">="),
        FilterOperator::In | FilterOperator::NotIn => {
            let values = split_list_values(&filter.value);
            let has_values = !values.is_empty();

            if !has_values {
                return Err(AppError::InvalidInput(
                    "Informe ao menos um valor, separado por vírgula.".to_string(),
                ));
            }

            let operator = if filter.operator == FilterOperator::In {
                "IN"
            } else {
                "NOT IN"
            };
            let placeholders = vec!["?"; values.len()].join(", ");

            FilterClause {
                sql: format!(" WHERE {as_text} {operator} ({placeholders})"),
                binds: values,
            }
        }
        FilterOperator::IsNull => null_clause("IS NULL"),
        FilterOperator::IsNotNull => null_clause("IS NOT NULL"),
    };

    Ok(clause)
}

fn build_count_sql(schema: &str, table: &str, filter_sql: &str) -> String {
    format!(
        "SELECT COUNT(*) FROM {}{filter_sql}",
        qualified_name(schema, table)
    )
}

fn build_order_clause(
    schema: &str,
    table: &str,
    sort: Option<&TableSort>,
    column_names: &[String],
) -> Result<String, AppError> {
    let Some(sort) = sort else {
        return Ok(String::new());
    };

    let is_known_column = column_names.contains(&sort.column);

    if !is_known_column {
        return Err(AppError::InvalidInput(format!(
            "Coluna {} não existe na tabela.",
            sort.column
        )));
    }

    let direction = if sort.is_descending { "DESC" } else { "ASC" };

    Ok(format!(
        " ORDER BY {}.{} {direction}",
        qualified_name(schema, table),
        quote_identifier(&sort.column)
    ))
}

fn is_binary_type(data_type: &str) -> bool {
    let binary_types = [
        "binary",
        "varbinary",
        "blob",
        "tinyblob",
        "mediumblob",
        "longblob",
    ];

    binary_types.contains(&data_type.to_ascii_lowercase().as_str())
}

fn select_expression(name: &str, data_type: &str) -> String {
    let quoted = quote_identifier(name);
    let lowered = data_type.to_ascii_lowercase();

    if is_binary_type(&lowered) {
        return format!("CONCAT('0x', LOWER(HEX({quoted}))) AS {quoted}");
    }

    match lowered.as_str() {
        "bit" => format!("CAST({quoted} + 0 AS CHAR) AS {quoted}"),
        "geometry" | "point" | "linestring" | "polygon" => {
            format!("ST_AsText({quoted}) AS {quoted}")
        }
        _ => format!("CAST({quoted} AS CHAR) AS {quoted}"),
    }
}

fn build_select_sql(
    schema: &str,
    table: &str,
    fields: &[(String, String)],
    filter_sql: &str,
    order_sql: &str,
    limit: u32,
    offset: u32,
) -> String {
    let select_list = fields
        .iter()
        .map(|(name, data_type)| select_expression(name, data_type))
        .collect::<Vec<_>>()
        .join(", ");
    let page_size = u64::from(limit) + 1;

    format!(
        "SELECT {select_list} FROM {}{filter_sql}{order_sql} LIMIT {page_size} OFFSET {offset}",
        qualified_name(schema, table)
    )
}

fn decode_as<'r, T, F>(row: &'r MySqlRow, index: usize, convert: F) -> Value
where
    T: sqlx::Decode<'r, MySql> + sqlx::Type<MySql>,
    F: FnOnce(T) -> Value,
{
    match row.try_get::<Option<T>, _>(index) {
        Ok(Some(value)) => convert(value),
        Ok(None) => Value::Null,
        Err(_) => unsupported_value(row.column(index).type_info().name()),
    }
}

fn unsupported_value(type_name: &str) -> Value {
    Value::String(format!("‹{}›", type_name.to_lowercase()))
}

fn json_number(number: f64) -> Value {
    serde_json::Number::from_f64(number).map_or(Value::Null, Value::Number)
}

fn decode_cell(row: &MySqlRow, index: usize) -> Value {
    use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};

    match row.column(index).type_info().name() {
        "BOOLEAN" => decode_as::<bool, _>(row, index, Value::Bool),
        "TINYINT" => decode_as::<i8, _>(row, index, |v| json!(v)),
        "TINYINT UNSIGNED" => decode_as::<u8, _>(row, index, |v| json!(v)),
        "SMALLINT" => decode_as::<i16, _>(row, index, |v| json!(v)),
        "SMALLINT UNSIGNED" | "YEAR" => decode_as::<u16, _>(row, index, |v| json!(v)),
        "MEDIUMINT" | "INT" => decode_as::<i32, _>(row, index, |v| json!(v)),
        "MEDIUMINT UNSIGNED" | "INT UNSIGNED" => decode_as::<u32, _>(row, index, |v| json!(v)),
        "BIGINT" => decode_as::<i64, _>(row, index, |v| json!(v)),
        "BIGINT UNSIGNED" | "BIT" => decode_as::<u64, _>(row, index, |v| json!(v)),
        "FLOAT" => decode_as::<f32, _>(row, index, |v| {
            v.to_string()
                .parse::<f64>()
                .map_or(Value::Null, json_number)
        }),
        "DOUBLE" => decode_as::<f64, _>(row, index, json_number),
        "DECIMAL" => {
            decode_as::<rust_decimal::Decimal, _>(row, index, |v| Value::String(v.to_string()))
        }
        "CHAR" | "VARCHAR" | "TEXT" | "TINYTEXT" | "MEDIUMTEXT" | "LONGTEXT" | "ENUM" | "SET" => {
            decode_as::<String, _>(row, index, Value::String)
        }
        "TIMESTAMP" => decode_as::<DateTime<Utc>, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f").to_string())
        }),
        "DATETIME" => decode_as::<NaiveDateTime, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f").to_string())
        }),
        "DATE" => decode_as::<NaiveDate, _>(row, index, |v| Value::String(v.to_string())),
        "TIME" => decode_as::<NaiveTime, _>(row, index, |v| {
            Value::String(v.format("%H:%M:%S%.3f").to_string())
        }),
        "JSON" => decode_as::<Value, _>(row, index, |v| v),
        "BINARY" | "VARBINARY" | "BLOB" | "TINYBLOB" | "MEDIUMBLOB" | "LONGBLOB" => {
            decode_as::<Vec<u8>, _>(row, index, |v| {
                let hex: String = v.iter().map(|byte| format!("{byte:02x}")).collect();
                Value::String(format!("0x{hex}"))
            })
        }
        other => unsupported_value(other),
    }
}

fn to_model_columns(columns: &[MySqlColumn]) -> Vec<Column> {
    columns
        .iter()
        .map(|column| Column {
            name: column.name().to_string(),
            type_name: column.type_info().name().to_lowercase(),
        })
        .collect()
}

async fn load_columns(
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

async fn load_fields(
    pool: &MySqlPool,
    schema: &str,
    table: &str,
) -> Result<Vec<(String, String)>, AppError> {
    let fields = sqlx::query_as(FIELDS_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    Ok(fields)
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

    let relations = rows
        .into_iter()
        .map(
            |(name, from_table, from_column, to_table, to_column)| Relation {
                name,
                from_table,
                from_column,
                to_table,
                to_column,
            },
        )
        .collect();

    Ok(relations)
}

fn is_text_type(type_name: &str) -> bool {
    let lowered = type_name.to_ascii_lowercase();
    let text_prefixes = [
        "varchar",
        "char",
        "text",
        "tinytext",
        "mediumtext",
        "longtext",
        "enum",
        "set",
        "binary",
        "varbinary",
        "blob",
        "tinyblob",
        "mediumblob",
        "longblob",
    ];

    text_prefixes
        .iter()
        .any(|prefix| lowered.starts_with(prefix))
}

fn normalize_value(value: Option<&str>, column: &ColumnInfo) -> Option<String> {
    let text = value?;
    let is_empty = text.is_empty();
    let should_become_null = is_empty && column.is_nullable && !is_text_type(&column.type_name);

    if should_become_null {
        return None;
    }

    Some(text.to_string())
}

fn build_update_sql(
    schema: &str,
    table: &str,
    target: &ColumnInfo,
    key_columns: &[&str],
) -> String {
    let conditions = key_columns
        .iter()
        .map(|column| format!("{} = ?", quote_identifier(column)))
        .collect::<Vec<_>>()
        .join(" AND ");

    format!(
        "UPDATE {} SET {} = ? WHERE {}",
        qualified_name(schema, table),
        quote_identifier(&target.name),
        conditions
    )
}

fn find_column<'a>(columns: &'a [ColumnInfo], name: &str) -> Result<&'a ColumnInfo, AppError> {
    columns
        .iter()
        .find(|column| column.name == name)
        .ok_or_else(|| AppError::InvalidInput(format!("Coluna {name} não existe.")))
}

fn build_insert_sql(schema: &str, table: &str, targets: &[&ColumnInfo]) -> String {
    let names = targets
        .iter()
        .map(|column| quote_identifier(&column.name))
        .collect::<Vec<_>>()
        .join(", ");
    let placeholders = vec!["?"; targets.len()].join(", ");

    format!(
        "INSERT INTO {} ({}) VALUES ({})",
        qualified_name(schema, table),
        names,
        placeholders
    )
}

fn build_delete_sql(schema: &str, table: &str, key_columns: &[&str]) -> String {
    let conditions = key_columns
        .iter()
        .map(|column| format!("{} = ?", quote_identifier(column)))
        .collect::<Vec<_>>()
        .join(" AND ");

    format!(
        "DELETE FROM {} WHERE {}",
        qualified_name(schema, table),
        conditions
    )
}

fn object_kind(table_type: &str) -> ObjectKind {
    match table_type {
        "fn" => ObjectKind::Function,
        "tg" => ObjectKind::Trigger,
        "VIEW" | "SYSTEM VIEW" => ObjectKind::View,
        _ => ObjectKind::Table,
    }
}

fn sort_objects(rows: Vec<(String, String)>) -> Vec<SchemaObject> {
    let mut objects: Vec<SchemaObject> = rows
        .into_iter()
        .map(|(name, table_type)| SchemaObject {
            kind: object_kind(&table_type),
            name,
        })
        .collect();

    objects.sort_by(|a, b| (a.kind as u8, &a.name).cmp(&(b.kind as u8, &b.name)));
    objects
}

fn build_index_definition(table: &str, row: &IndexRow) -> String {
    let (name, non_unique, columns, index_type) = row;

    if name == "PRIMARY" {
        return format!("PRIMARY KEY ({columns}) USING {index_type}");
    }

    let unique = if *non_unique == 0 { "UNIQUE " } else { "" };

    format!(
        "CREATE {unique}INDEX {} ON {} ({columns}) USING {index_type}",
        quote_identifier(name),
        quote_identifier(table)
    )
}

fn build_trigger_definition(table: &str, row: &TriggerRow) -> String {
    let (name, timing, event, statement) = row;

    format!(
        "CREATE TRIGGER {} {timing} {event} ON {} FOR EACH ROW {statement}",
        quote_identifier(name),
        quote_identifier(table)
    )
}

#[async_trait]
impl DatabaseDriver for MySqlDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        let version: String = sqlx::query_scalar("select cast(version() as char)")
            .fetch_one(&self.pool)
            .await?;

        Ok(format!("MySQL {version}"))
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        let size: u64 = sqlx::query_scalar(DATABASE_SIZE_SQL)
            .fetch_one(&self.pool)
            .await?;

        Ok(size)
    }

    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError> {
        let start = Instant::now();

        if !is_row_returning(sql) {
            let done = sqlx::query(sql).execute(&self.pool).await?;

            return Ok(QueryResult {
                columns: Vec::new(),
                rows: Vec::new(),
                affected_rows: done.rows_affected(),
                elapsed_ms: start.elapsed().as_millis() as u64,
                has_more: false,
            });
        }

        let mut stream = sqlx::query(sql).fetch(&self.pool);
        let mut columns: Vec<Column> = Vec::new();
        let mut rows: Vec<Vec<Value>> = Vec::new();
        let mut has_more = false;

        while let Some(row) = stream.try_next().await? {
            let is_first_row = columns.is_empty();

            if is_first_row {
                columns = to_model_columns(row.columns());
            }

            let has_reached_limit = rows.len() >= limit;

            if has_reached_limit {
                has_more = true;
                break;
            }

            rows.push(
                (0..row.len())
                    .map(|index| decode_cell(&row, index))
                    .collect(),
            );
        }

        drop(stream);

        let has_no_rows = rows.is_empty();

        if has_no_rows {
            columns = self.describe_columns(sql).await;
        }

        Ok(QueryResult {
            columns,
            rows,
            affected_rows: 0,
            elapsed_ms: start.elapsed().as_millis() as u64,
            has_more,
        })
    }

    async fn list_objects(&self, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
        let rows: Vec<(String, String)> = sqlx::query_as(OBJECTS_SQL)
            .bind(schema)
            .bind(schema)
            .bind(schema)
            .fetch_all(&self.pool)
            .await?;

        Ok(sort_objects(rows))
    }

    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
    ) -> Result<u64, AppError> {
        let fields = load_fields(&self.pool, schema, table).await?;
        let column_names: Vec<String> = fields.into_iter().map(|(name, _)| name).collect();
        let clause = build_filter_clause(filter, &column_names)?;
        let sql = build_count_sql(schema, table, &clause.sql);
        let total: i64 = bind_filter(sqlx::query(&sql), clause.binds)
            .fetch_one(&self.pool)
            .await?
            .try_get(0)?;

        Ok(u64::try_from(total).unwrap_or(0))
    }

    async fn fetch_table_rows(
        &self,
        schema: &str,
        table: &str,
        filter: Option<&TableFilter>,
        sort: Option<&TableSort>,
        limit: u32,
        offset: u32,
    ) -> Result<QueryResult, AppError> {
        let start = Instant::now();
        let fields = load_fields(&self.pool, schema, table).await?;
        let has_columns = !fields.is_empty();

        if !has_columns {
            return Err(AppError::InvalidInput(format!(
                "Tabela {schema}.{table} não encontrada."
            )));
        }

        let column_names: Vec<String> = fields.iter().map(|(name, _)| name.clone()).collect();
        let clause = build_filter_clause(filter, &column_names)?;
        let order_sql = build_order_clause(schema, table, sort, &column_names)?;
        let sql = build_select_sql(
            schema,
            table,
            &fields,
            &clause.sql,
            &order_sql,
            limit,
            offset,
        );

        let fetched = bind_filter(sqlx::query(&sql), clause.binds)
            .fetch_all(&self.pool)
            .await?;
        let page_size = limit as usize;
        let has_more = fetched.len() > page_size;

        let rows = fetched
            .iter()
            .take(page_size)
            .map(|row| {
                (0..column_names.len())
                    .map(|index| match row.try_get::<Option<String>, _>(index) {
                        Ok(Some(text)) => Value::String(text),
                        _ => Value::Null,
                    })
                    .collect()
            })
            .collect();

        let columns = fields
            .into_iter()
            .map(|(name, type_name)| Column { name, type_name })
            .collect();

        Ok(QueryResult {
            columns,
            rows,
            affected_rows: 0,
            elapsed_ms: start.elapsed().as_millis() as u64,
            has_more,
        })
    }

    async fn describe_table(&self, schema: &str, table: &str) -> Result<TableStructure, AppError> {
        let columns = load_columns(&self.pool, schema, table).await?;

        let index_rows: Vec<IndexRow> = sqlx::query_as(INDEXES_SQL)
            .bind(schema)
            .bind(table)
            .fetch_all(&self.pool)
            .await?;

        let trigger_rows: Vec<TriggerRow> = sqlx::query_as(TRIGGERS_SQL)
            .bind(schema)
            .bind(table)
            .fetch_all(&self.pool)
            .await?;

        let relations =
            load_relations(&self.pool, schema, table, RelationDirection::Outgoing).await?;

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

    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError> {
        let sql = format!("SHOW CREATE TABLE {}", qualified_name(schema, table));
        let row = sqlx::query(&sql).fetch_one(&self.pool).await?;
        let ddl: String = row.try_get(1)?;

        Ok(format!("{ddl};"))
    }

    async fn get_diagram(&self, schema: &str, table: &str) -> Result<Diagram, AppError> {
        let mut relations =
            load_relations(&self.pool, schema, table, RelationDirection::Outgoing).await?;
        relations
            .extend(load_relations(&self.pool, schema, table, RelationDirection::Incoming).await?);

        let neighbors: BTreeSet<String> = relations
            .iter()
            .flat_map(|relation| [relation.from_table.clone(), relation.to_table.clone()])
            .filter(|name| name != table)
            .collect();

        let mut table_names = vec![table.to_string()];
        table_names.extend(neighbors.into_iter().take(MAX_DIAGRAM_NEIGHBORS));

        let mut tables = Vec::with_capacity(table_names.len());

        for name in &table_names {
            let columns = load_columns(&self.pool, schema, name).await?;
            let foreign_columns: BTreeSet<String> =
                load_relations(&self.pool, schema, name, RelationDirection::Outgoing)
                    .await?
                    .into_iter()
                    .map(|relation| relation.from_column)
                    .collect();

            let diagram_columns = columns
                .into_iter()
                .map(|column| DiagramColumn {
                    is_foreign: foreign_columns.contains(&column.name),
                    name: column.name,
                    type_name: column.type_name,
                    is_primary: column.is_primary,
                })
                .collect();

            tables.push(DiagramTable {
                name: name.clone(),
                columns: diagram_columns,
            });
        }

        let mut seen: BTreeSet<(String, String, String)> = BTreeSet::new();
        relations.retain(|relation| {
            let is_visible = table_names.contains(&relation.from_table)
                && table_names.contains(&relation.to_table);
            let key = (
                relation.name.clone(),
                relation.from_table.clone(),
                relation.from_column.clone(),
            );

            is_visible && seen.insert(key)
        });

        Ok(Diagram {
            focus_table: table.to_string(),
            tables,
            relations,
        })
    }

    async fn apply_changes(
        &self,
        schema: &str,
        table: &str,
        changes: &[RowChange],
        inserts: &[RowInsert],
    ) -> Result<u64, AppError> {
        let columns = load_columns(&self.pool, schema, table).await?;
        let mut transaction = self.pool.begin().await?;
        let mut updated_rows = 0;

        for change in changes {
            let target = find_column(&columns, &change.column)?;

            let has_unknown_key = change
                .key
                .iter()
                .any(|key| !columns.iter().any(|column| column.name == key.column));

            if has_unknown_key {
                return Err(AppError::InvalidInput(
                    "Chave primária inválida para esta tabela.".to_string(),
                ));
            }

            let key_columns: Vec<&str> = change.key.iter().map(|key| key.column.as_str()).collect();
            let sql = build_update_sql(schema, table, target, &key_columns);
            let mut query =
                sqlx::query(&sql).bind(normalize_value(change.value.as_deref(), target));

            for key in &change.key {
                query = query.bind(key.value.clone());
            }

            let done = query.execute(&mut *transaction).await?;
            let was_single_row = done.rows_affected() == 1;

            if !was_single_row {
                return Err(AppError::InvalidInput(format!(
                    "A linha com {} = {} não foi encontrada. Recarregue os dados e tente de novo.",
                    change
                        .key
                        .first()
                        .map_or("chave", |key| key.column.as_str()),
                    change.key.first().map_or("", |key| key.value.as_str())
                )));
            }

            updated_rows += 1;
        }

        for insert in inserts {
            let targets = insert
                .values
                .iter()
                .map(|value| find_column(&columns, &value.column))
                .collect::<Result<Vec<_>, _>>()?;
            let sql = build_insert_sql(schema, table, &targets);
            let query = insert.values.iter().zip(&targets).fold(
                sqlx::query(&sql),
                |query, (value, target)| {
                    query.bind(normalize_value(value.value.as_deref(), target))
                },
            );

            query.execute(&mut *transaction).await?;
            updated_rows += 1;
        }

        transaction.commit().await?;

        Ok(updated_rows)
    }

    async fn delete_rows(
        &self,
        schema: &str,
        table: &str,
        rows: &[RowKey],
    ) -> Result<u64, AppError> {
        let columns = load_columns(&self.pool, schema, table).await?;
        let mut primary_columns: Vec<&str> = columns
            .iter()
            .filter(|column| column.is_primary)
            .map(|column| column.name.as_str())
            .collect();
        primary_columns.sort_unstable();
        let mut transaction = self.pool.begin().await?;
        let mut deleted_rows = 0;

        for row in rows {
            let key_columns: Vec<&str> = row.key.iter().map(|key| key.column.as_str()).collect();
            let mut sorted_columns = key_columns.clone();
            sorted_columns.sort_unstable();
            let is_primary_key = !primary_columns.is_empty() && sorted_columns == primary_columns;

            if !is_primary_key {
                return Err(AppError::InvalidInput(
                    "A exclusão exige a chave primária completa da tabela.".to_string(),
                ));
            }

            let sql = build_delete_sql(schema, table, &key_columns);
            let mut query = sqlx::query(&sql);

            for key in &row.key {
                query = query.bind(key.value.clone());
            }

            let done = query.execute(&mut *transaction).await?;
            let was_single_row = done.rows_affected() == 1;

            if !was_single_row {
                return Err(AppError::InvalidInput(
                    "Uma das linhas não foi encontrada. Recarregue os dados e tente de novo."
                        .to_string(),
                ));
            }

            deleted_rows += 1;
        }

        transaction.commit().await?;

        Ok(deleted_rows)
    }

    async fn close(&self) {
        self.pool.close().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: column.to_string(),
            operator,
            value: value.to_string(),
        }
    }

    fn column(name: &str, type_name: &str, is_nullable: bool) -> ColumnInfo {
        ColumnInfo {
            name: name.to_string(),
            type_name: type_name.to_string(),
            is_nullable,
            default_value: None,
            comment: None,
            is_primary: false,
        }
    }

    #[test]
    fn quotes_identifiers_with_backticks() {
        assert_eq!(quote_identifier("users"), "`users`");
        assert_eq!(quote_identifier("we`ird"), "`we``ird`");
    }

    #[test]
    fn builds_equality_filter_on_text_cast() {
        let clause = build_filter_clause(
            Some(&filter("name", FilterOperator::Equals, "ana")),
            &names(&["id", "name"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE CAST(`name` AS CHAR) = ?");
        assert_eq!(clause.binds, vec!["ana".to_string()]);
    }

    #[test]
    fn builds_case_insensitive_like_with_lowered_sides() {
        let clause = build_filter_clause(
            Some(&filter("name", FilterOperator::Ilike, "AN%")),
            &names(&["name"]),
        )
        .unwrap();

        assert_eq!(
            clause.sql,
            " WHERE LOWER(CAST(`name` AS CHAR)) LIKE LOWER(?)"
        );
    }

    #[test]
    fn builds_in_filter_with_one_placeholder_per_value() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::In, "1, 2,3")),
            &names(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE CAST(`id` AS CHAR) IN (?, ?, ?)");
        assert_eq!(clause.binds, names(&["1", "2", "3"]));
    }

    #[test]
    fn rejects_in_filter_without_values() {
        let result = build_filter_clause(
            Some(&filter("id", FilterOperator::In, " , ")),
            &names(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn rejects_unknown_filter_column() {
        let result = build_filter_clause(
            Some(&filter("nope", FilterOperator::IsNull, "")),
            &names(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn builds_null_filter_without_binds() {
        let clause = build_filter_clause(
            Some(&filter("name", FilterOperator::IsNotNull, "")),
            &names(&["name"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE `name` IS NOT NULL");
        assert!(clause.binds.is_empty());
    }

    #[test]
    fn selects_binary_columns_as_hex_and_others_as_text() {
        assert_eq!(
            select_expression("data", "varbinary"),
            "CONCAT('0x', LOWER(HEX(`data`))) AS `data`"
        );
        assert_eq!(
            select_expression("created_at", "datetime"),
            "CAST(`created_at` AS CHAR) AS `created_at`"
        );
    }

    #[test]
    fn builds_paged_select_with_one_extra_row() {
        let fields = vec![("id".to_string(), "int".to_string())];
        let sql = build_select_sql(
            "shop",
            "users",
            &fields,
            "",
            " ORDER BY `shop`.`users`.`id` ASC",
            100,
            200,
        );

        assert_eq!(
            sql,
            "SELECT CAST(`id` AS CHAR) AS `id` FROM `shop`.`users` ORDER BY `shop`.`users`.`id` ASC LIMIT 101 OFFSET 200"
        );
    }

    #[test]
    fn turns_empty_text_into_null_only_for_nullable_non_text_columns() {
        assert_eq!(normalize_value(Some(""), &column("age", "int", true)), None);
        assert_eq!(
            normalize_value(Some(""), &column("name", "varchar(80)", true)),
            Some(String::new())
        );
        assert_eq!(
            normalize_value(Some(""), &column("age", "int", false)),
            Some(String::new())
        );
    }

    #[test]
    fn builds_update_and_delete_with_positional_placeholders() {
        let target = column("name", "varchar(80)", true);

        assert_eq!(
            build_update_sql("shop", "users", &target, &["id", "tenant"]),
            "UPDATE `shop`.`users` SET `name` = ? WHERE `id` = ? AND `tenant` = ?"
        );
        assert_eq!(
            build_delete_sql("shop", "users", &["id"]),
            "DELETE FROM `shop`.`users` WHERE `id` = ?"
        );
    }

    #[test]
    fn sorts_tables_then_views_then_functions_then_triggers() {
        let rows = vec![
            ("audit_users".to_string(), "tg".to_string()),
            ("calc_total".to_string(), "fn".to_string()),
            ("users_view".to_string(), "VIEW".to_string()),
            ("users".to_string(), "BASE TABLE".to_string()),
        ];

        let objects = sort_objects(rows);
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

    #[test]
    fn builds_insert_with_explicit_columns() {
        let id = column("id", "int4", false);
        let name = column("name", "text", true);

        assert_eq!(
            build_insert_sql("app", "users", &[&id, &name]),
            "INSERT INTO `app`.`users` (`id`, `name`) VALUES (?, ?)"
        );
    }

    #[test]
    fn builds_insert_with_only_defaults() {
        assert_eq!(
            build_insert_sql("app", "users", &[]),
            "INSERT INTO `app`.`users` () VALUES ()"
        );
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    use crate::models::{KeyValue, SshSettings};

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
}
