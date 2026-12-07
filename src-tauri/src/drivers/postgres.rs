use std::{
    collections::BTreeSet,
    time::{Duration, Instant},
};

use async_trait::async_trait;
use futures_util::TryStreamExt;
use serde_json::{json, Value};
use sqlx::{
    postgres::{PgColumn, PgConnectOptions, PgPoolOptions, PgRow, PgSslMode},
    Column as _, ConnectOptions, Connection as _, Executor, PgPool, Postgres, Row, TypeInfo,
};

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
const ROW_RETURNING_KEYWORDS: [&str; 8] = [
    "select", "with", "show", "explain", "values", "table", "describe", "desc",
];

const COLUMNS_SQL: &str = "select a.attname::text, format_type(a.atttypid, a.atttypmod), not a.attnotnull, \
    pg_get_expr(d.adbin, d.adrelid), col_description(a.attrelid, a.attnum)::text, \
    coalesce(bool_or(i.indisprimary), false) \
    from pg_attribute a \
    join pg_class c on c.oid = a.attrelid \
    join pg_namespace n on n.oid = c.relnamespace \
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum \
    left join pg_index i on i.indrelid = a.attrelid and i.indisprimary and a.attnum = any(i.indkey) \
    where n.nspname = $1 and c.relname = $2 and a.attnum > 0 and not a.attisdropped \
    group by a.attnum, a.attname, a.atttypid, a.atttypmod, a.attnotnull, d.adbin, d.adrelid, a.attrelid \
    order by a.attnum";

const INDEXES_SQL: &str =
    "select i.relname::text, pg_get_indexdef(x.indexrelid), x.indisunique, x.indisprimary \
    from pg_index x \
    join pg_class t on t.oid = x.indrelid \
    join pg_class i on i.oid = x.indexrelid \
    join pg_namespace n on n.oid = t.relnamespace \
    where n.nspname = $1 and t.relname = $2 order by i.relname";

const TRIGGERS_SQL: &str = "select g.tgname::text, pg_get_triggerdef(g.oid) \
    from pg_trigger g \
    join pg_class t on t.oid = g.tgrelid \
    join pg_namespace n on n.oid = t.relnamespace \
    where n.nspname = $1 and t.relname = $2 and not g.tgisinternal order by g.tgname";

const RELATIONS_SQL: &str = "select con.conname::text, t.relname::text, a.attname::text, rt.relname::text, ra.attname::text \
    from pg_constraint con \
    join pg_class t on t.oid = con.conrelid \
    join pg_namespace n on n.oid = t.relnamespace \
    join pg_class rt on rt.oid = con.confrelid \
    join lateral unnest(con.conkey, con.confkey) as k(a1, a2) on true \
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.a1 \
    join pg_attribute ra on ra.attrelid = con.confrelid and ra.attnum = k.a2 \
    where con.contype = 'f' and n.nspname = $1 and ";

type ColumnRow = (String, String, bool, Option<String>, Option<String>, bool);
type RelationRow = (String, String, String, String, String);

#[derive(Clone, Copy)]
enum RelationDirection {
    Outgoing,
    Incoming,
}

pub struct PostgresDriver {
    pool: PgPool,
}

impl PostgresDriver {
    pub async fn connect(params: &ConnectionParams) -> Result<Self, AppError> {
        let options = connect_options(params);
        let probe = tokio::time::timeout(ACQUIRE_TIMEOUT, options.connect()).await;

        let connection = match probe {
            Ok(Ok(connection)) => connection,
            Ok(Err(error)) => {
                tracing::error!(error = %error, "failed to open postgres connection");
                return Err(AppError::Connection(error.to_string()));
            }
            Err(_) => {
                tracing::error!("postgres connection timed out");
                return Err(AppError::Connection(format!(
                    "tempo esgotado ao tentar alcançar {}:{}. Verifique host, porta e firewall.",
                    params.host, params.port
                )));
            }
        };

        if let Err(error) = connection.close().await {
            tracing::warn!(error = %error, "failed to close probe connection");
        }

        let pool = PgPoolOptions::new()
            .max_connections(MAX_CONNECTIONS)
            .acquire_timeout(ACQUIRE_TIMEOUT)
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

fn ssl_mode(params: &ConnectionParams) -> PgSslMode {
    let is_ssl_disabled = !params.is_ssl_enabled;

    if is_ssl_disabled {
        return PgSslMode::Prefer;
    }

    if params.should_reject_unauthorized {
        PgSslMode::VerifyCa
    } else {
        PgSslMode::Require
    }
}

fn connect_options(params: &ConnectionParams) -> PgConnectOptions {
    let mut options = PgConnectOptions::new()
        .host(&params.host)
        .port(params.port)
        .username(&params.user)
        .password(&params.password)
        .ssl_mode(ssl_mode(params));

    let has_database = !params.database.is_empty();

    if has_database {
        options = options.database(&params.database);
    }

    if params.is_read_only {
        options = options.options([("default_transaction_read_only", "on")]);
    }

    options
}

pub fn quote_identifier(identifier: &str) -> String {
    format!("\"{}\"", identifier.replace('"', "\"\""))
}

fn qualified_name(schema: &str, table: &str) -> String {
    format!("{}.{}", quote_identifier(schema), quote_identifier(table))
}

pub fn is_row_returning(sql: &str) -> bool {
    let trimmed = sql.trim_start_matches(|c: char| c == '(' || c.is_whitespace());
    let first_word = trimmed
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    let has_row_keyword = ROW_RETURNING_KEYWORDS.contains(&first_word.as_str());
    let has_returning_clause = sql.to_ascii_lowercase().contains("returning");

    has_row_keyword || has_returning_clause
}

#[derive(Debug, PartialEq)]
enum FilterBind {
    Text(String),
    List(Vec<String>),
}

#[derive(Debug, PartialEq)]
struct FilterClause {
    sql: String,
    bind: Option<FilterBind>,
}

type FilterQuery<'q> = sqlx::query::Query<'q, Postgres, sqlx::postgres::PgArguments>;

fn bind_filter(query: FilterQuery<'_>, bind: Option<FilterBind>) -> FilterQuery<'_> {
    match bind {
        Some(FilterBind::Text(value)) => query.bind(value),
        Some(FilterBind::List(values)) => query.bind(values),
        None => query,
    }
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
    columns: &[(String, String)],
) -> Result<FilterClause, AppError> {
    let empty = FilterClause {
        sql: String::new(),
        bind: None,
    };

    let Some(filter) = filter else {
        return Ok(empty);
    };

    let has_column = !filter.column.is_empty();

    if !has_column {
        return Ok(empty);
    }

    let Some((_, type_name)) = columns.iter().find(|(name, _)| *name == filter.column) else {
        return Err(AppError::InvalidInput(format!(
            "Coluna {} não existe.",
            filter.column
        )));
    };

    let quoted = quote_identifier(&filter.column);
    let as_text = format!("{quoted}::text");
    let text_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {as_text} {operator} $1"),
        bind: Some(FilterBind::Text(filter.value.clone())),
    };
    let typed_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator} $1::{type_name}"),
        bind: Some(FilterBind::Text(filter.value.clone())),
    };
    let null_clause = |operator: &str| FilterClause {
        sql: format!(" WHERE {quoted} {operator}"),
        bind: None,
    };

    let clause = match filter.operator {
        FilterOperator::Equals => text_clause("="),
        FilterOperator::NotEquals => text_clause("<>"),
        FilterOperator::Like => text_clause("LIKE"),
        FilterOperator::NotLike => text_clause("NOT LIKE"),
        FilterOperator::Ilike => text_clause("ILIKE"),
        FilterOperator::NotIlike => text_clause("NOT ILIKE"),
        FilterOperator::LessThan => typed_clause("<"),
        FilterOperator::LessThanOrEqual => typed_clause("<="),
        FilterOperator::GreaterThan => typed_clause(">"),
        FilterOperator::GreaterThanOrEqual => typed_clause(">="),
        FilterOperator::In | FilterOperator::NotIn => {
            let values = split_list_values(&filter.value);
            let has_values = !values.is_empty();

            if !has_values {
                return Err(AppError::InvalidInput(
                    "Informe ao menos um valor, separado por vírgula.".to_string(),
                ));
            }

            let is_in = filter.operator == FilterOperator::In;
            let sql = if is_in {
                format!(" WHERE {as_text} = ANY($1)")
            } else {
                format!(" WHERE {as_text} <> ALL($1)")
            };

            FilterClause {
                sql,
                bind: Some(FilterBind::List(values)),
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

fn build_select_sql(
    schema: &str,
    table: &str,
    column_names: &[String],
    filter_sql: &str,
    order_sql: &str,
    limit: u32,
    offset: u32,
) -> String {
    let select_list = column_names
        .iter()
        .map(|name| {
            format!(
                "{}::text AS {}",
                quote_identifier(name),
                quote_identifier(name)
            )
        })
        .collect::<Vec<_>>()
        .join(", ");
    let page_size = u64::from(limit) + 1;

    format!(
        "SELECT {select_list} FROM {}{filter_sql}{order_sql} LIMIT {page_size} OFFSET {offset}",
        qualified_name(schema, table)
    )
}

fn decode_as<'r, T, F>(row: &'r PgRow, index: usize, convert: F) -> Value
where
    T: sqlx::Decode<'r, Postgres> + sqlx::Type<Postgres>,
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

fn decode_cell(row: &PgRow, index: usize) -> Value {
    use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};

    match row.column(index).type_info().name() {
        "BOOL" => decode_as::<bool, _>(row, index, Value::Bool),
        "INT2" => decode_as::<i16, _>(row, index, |v| json!(v)),
        "INT4" => decode_as::<i32, _>(row, index, |v| json!(v)),
        "INT8" => decode_as::<i64, _>(row, index, |v| json!(v)),
        "FLOAT4" => decode_as::<f32, _>(row, index, |v| {
            v.to_string()
                .parse::<f64>()
                .map_or(Value::Null, json_number)
        }),
        "FLOAT8" => decode_as::<f64, _>(row, index, json_number),
        "NUMERIC" => {
            decode_as::<rust_decimal::Decimal, _>(row, index, |v| Value::String(v.to_string()))
        }
        "TEXT" | "VARCHAR" | "BPCHAR" | "NAME" | "CITEXT" => {
            decode_as::<String, _>(row, index, Value::String)
        }
        "UUID" => decode_as::<uuid::Uuid, _>(row, index, |v| Value::String(v.to_string())),
        "TIMESTAMPTZ" => decode_as::<DateTime<Utc>, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f%:z").to_string())
        }),
        "TIMESTAMP" => decode_as::<NaiveDateTime, _>(row, index, |v| {
            Value::String(v.format("%Y-%m-%d %H:%M:%S%.3f").to_string())
        }),
        "DATE" => decode_as::<NaiveDate, _>(row, index, |v| Value::String(v.to_string())),
        "TIME" => decode_as::<NaiveTime, _>(row, index, |v| {
            Value::String(v.format("%H:%M:%S%.3f").to_string())
        }),
        "JSON" | "JSONB" => decode_as::<Value, _>(row, index, |v| v),
        "BYTEA" => decode_as::<Vec<u8>, _>(row, index, |v| {
            let hex: String = v.iter().map(|byte| format!("{byte:02x}")).collect();
            Value::String(format!("\\x{hex}"))
        }),
        "_TEXT" | "_VARCHAR" => decode_as::<Vec<String>, _>(row, index, |v| json!(v)),
        "_INT2" => decode_as::<Vec<i16>, _>(row, index, |v| json!(v)),
        "_INT4" => decode_as::<Vec<i32>, _>(row, index, |v| json!(v)),
        "_INT8" => decode_as::<Vec<i64>, _>(row, index, |v| json!(v)),
        "_BOOL" => decode_as::<Vec<bool>, _>(row, index, |v| json!(v)),
        "_UUID" => decode_as::<Vec<uuid::Uuid>, _>(row, index, |v| {
            Value::Array(v.iter().map(|id| Value::String(id.to_string())).collect())
        }),
        other => unsupported_value(other),
    }
}

fn to_model_columns(columns: &[PgColumn]) -> Vec<Column> {
    columns
        .iter()
        .map(|column| Column {
            name: column.name().to_string(),
            type_name: column.type_info().name().to_lowercase(),
        })
        .collect()
}

async fn load_columns(
    pool: &PgPool,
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
                is_nullable,
                default_value,
                comment,
                is_primary,
            },
        )
        .collect();

    Ok(columns)
}

async fn load_relations(
    pool: &PgPool,
    schema: &str,
    table: &str,
    direction: RelationDirection,
) -> Result<Vec<Relation>, AppError> {
    let table_filter = match direction {
        RelationDirection::Outgoing => "t.relname = $2",
        RelationDirection::Incoming => "rt.relname = $2",
    };
    let sql = format!("{RELATIONS_SQL}{table_filter} order by 1");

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
    let text_prefixes = ["text", "character", "citext", "name", "\"char\""];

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
        .enumerate()
        .map(|(index, column)| format!("{}::text = ${}", quote_identifier(column), index + 2))
        .collect::<Vec<_>>()
        .join(" AND ");

    format!(
        "UPDATE {} SET {} = $1::{} WHERE {}",
        qualified_name(schema, table),
        quote_identifier(&target.name),
        target.type_name,
        conditions
    )
}

fn key_columns_in_order(row: &RowKey) -> Vec<&str> {
    row.key.iter().map(|key| key.column.as_str()).collect()
}

fn find_column<'a>(columns: &'a [ColumnInfo], name: &str) -> Result<&'a ColumnInfo, AppError> {
    columns
        .iter()
        .find(|column| column.name == name)
        .ok_or_else(|| AppError::InvalidInput(format!("Coluna {name} não existe.")))
}

fn build_insert_sql(schema: &str, table: &str, targets: &[&ColumnInfo]) -> String {
    let has_values = !targets.is_empty();

    if !has_values {
        return format!(
            "INSERT INTO {} DEFAULT VALUES",
            qualified_name(schema, table)
        );
    }

    let names = targets
        .iter()
        .map(|column| quote_identifier(&column.name))
        .collect::<Vec<_>>()
        .join(", ");
    let placeholders = targets
        .iter()
        .enumerate()
        .map(|(index, column)| format!("${}::{}", index + 1, column.type_name))
        .collect::<Vec<_>>()
        .join(", ");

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
        .enumerate()
        .map(|(index, column)| format!("{}::text = ${}", quote_identifier(column), index + 1))
        .collect::<Vec<_>>()
        .join(" AND ");

    format!(
        "DELETE FROM {} WHERE {}",
        qualified_name(schema, table),
        conditions
    )
}

fn build_ddl(schema: &str, table: &str, columns: &[ColumnInfo]) -> String {
    let mut lines: Vec<String> = columns
        .iter()
        .map(|column| {
            let mut line = format!("  {} {}", quote_identifier(&column.name), column.type_name);

            if !column.is_nullable {
                line.push_str(" NOT NULL");
            }

            if let Some(default_value) = &column.default_value {
                line.push_str(&format!(" DEFAULT {default_value}"));
            }

            line
        })
        .collect();

    let primary_columns: Vec<String> = columns
        .iter()
        .filter(|column| column.is_primary)
        .map(|column| quote_identifier(&column.name))
        .collect();
    let has_primary_key = !primary_columns.is_empty();

    if has_primary_key {
        lines.push(format!("  PRIMARY KEY ({})", primary_columns.join(", ")));
    }

    format!(
        "CREATE TABLE {} (\n{}\n);",
        qualified_name(schema, table),
        lines.join(",\n")
    )
}

#[async_trait]
impl DatabaseDriver for PostgresDriver {
    async fn server_version(&self) -> Result<String, AppError> {
        let version: String = sqlx::query_scalar("select version()")
            .fetch_one(&self.pool)
            .await?;

        Ok(version)
    }

    async fn database_size(&self) -> Result<u64, AppError> {
        let size: i64 = sqlx::query_scalar("select pg_database_size(current_database())")
            .fetch_one(&self.pool)
            .await?;

        Ok(u64::try_from(size).unwrap_or_default())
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
        let rows: Vec<(String, String)> = sqlx::query_as(
            "select c.relname::text, c.relkind::text from pg_class c \
             join pg_namespace n on n.oid = c.relnamespace \
             where n.nspname = $1 and c.relkind in ('r','p','v','m','f') \
             union \
             select p.proname::text, 'fn' from pg_proc p \
             join pg_namespace n on n.oid = p.pronamespace \
             where n.nspname = $1 and p.prokind in ('f','p') \
             union \
             select t.tgname::text, 'tg' from pg_trigger t \
             join pg_class c on c.oid = t.tgrelid \
             join pg_namespace n on n.oid = c.relnamespace \
             where n.nspname = $1 and not t.tgisinternal",
        )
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
        let columns = load_columns(&self.pool, schema, table).await?;
        let typed_columns: Vec<(String, String)> = columns
            .into_iter()
            .map(|column| (column.name, column.type_name))
            .collect();
        let clause = build_filter_clause(filter, &typed_columns)?;
        let sql = build_count_sql(schema, table, &clause.sql);
        let total: i64 = bind_filter(sqlx::query(&sql), clause.bind)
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

        let column_rows: Vec<(String, String)> = sqlx::query_as(
            "select column_name::text, udt_name::text from information_schema.columns \
             where table_schema = $1 and table_name = $2 order by ordinal_position",
        )
        .bind(schema)
        .bind(table)
        .fetch_all(&self.pool)
        .await?;

        let has_columns = !column_rows.is_empty();

        if !has_columns {
            return Err(AppError::InvalidInput(format!(
                "Tabela {schema}.{table} não encontrada."
            )));
        }

        let column_names: Vec<String> = column_rows.iter().map(|(name, _)| name.clone()).collect();
        let clause = build_filter_clause(filter, &column_rows)?;
        let order_sql = build_order_clause(schema, table, sort, &column_names)?;
        let sql = build_select_sql(
            schema,
            table,
            &column_names,
            &clause.sql,
            &order_sql,
            limit,
            offset,
        );

        let fetched = bind_filter(sqlx::query(&sql), clause.bind)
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

        let columns = column_rows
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

        let index_rows: Vec<(String, String, bool, bool)> = sqlx::query_as(INDEXES_SQL)
            .bind(schema)
            .bind(table)
            .fetch_all(&self.pool)
            .await?;

        let trigger_rows: Vec<(String, String)> = sqlx::query_as(TRIGGERS_SQL)
            .bind(schema)
            .bind(table)
            .fetch_all(&self.pool)
            .await?;

        let relations =
            load_relations(&self.pool, schema, table, RelationDirection::Outgoing).await?;

        let indexes = index_rows
            .into_iter()
            .map(|(name, definition, is_unique, is_primary)| IndexInfo {
                name,
                definition,
                is_unique,
                is_primary,
            })
            .collect();

        let triggers = trigger_rows
            .into_iter()
            .map(|(name, definition)| TriggerInfo { name, definition })
            .collect();

        Ok(TableStructure {
            columns,
            indexes,
            relations,
            triggers,
        })
    }

    async fn get_table_ddl(&self, schema: &str, table: &str) -> Result<String, AppError> {
        let columns = load_columns(&self.pool, schema, table).await?;

        Ok(build_ddl(schema, table, &columns))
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
            let mut key_columns: Vec<&str> =
                row.key.iter().map(|key| key.column.as_str()).collect();
            key_columns.sort_unstable();
            let is_primary_key = !primary_columns.is_empty() && key_columns == primary_columns;

            if !is_primary_key {
                return Err(AppError::InvalidInput(
                    "A exclusão exige a chave primária completa da tabela.".to_string(),
                ));
            }

            let sql = build_delete_sql(schema, table, &key_columns_in_order(row));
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

fn object_kind(pg_kind: &str) -> ObjectKind {
    match pg_kind {
        "fn" => ObjectKind::Function,
        "tg" => ObjectKind::Trigger,
        "v" | "m" => ObjectKind::View,
        _ => ObjectKind::Table,
    }
}

fn sort_objects(rows: Vec<(String, String)>) -> Vec<SchemaObject> {
    let mut objects: Vec<SchemaObject> = rows
        .into_iter()
        .map(|(name, pg_kind)| SchemaObject {
            kind: object_kind(&pg_kind),
            name,
        })
        .collect();

    objects.sort_by(|a, b| (a.kind as u8, &a.name).cmp(&(b.kind as u8, &b.name)));
    objects
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::SshSettings;

    #[test]
    fn sorts_tables_then_views_then_functions() {
        let rows = vec![
            ("uuid_nil".to_string(), "fn".to_string()),
            ("users_view".to_string(), "v".to_string()),
            ("users".to_string(), "r".to_string()),
            ("accounts".to_string(), "f".to_string()),
            ("audit_users".to_string(), "tg".to_string()),
        ];

        let objects = sort_objects(rows);
        let names: Vec<&str> = objects.iter().map(|object| object.name.as_str()).collect();

        assert_eq!(
            names,
            ["accounts", "users", "users_view", "uuid_nil", "audit_users"]
        );
        assert_eq!(objects[2].kind, ObjectKind::View);
        assert_eq!(objects[3].kind, ObjectKind::Function);
        assert_eq!(objects[4].kind, ObjectKind::Trigger);
    }

    fn names(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    fn typed(values: &[&str]) -> Vec<(String, String)> {
        values
            .iter()
            .map(|value| (value.to_string(), "integer".to_string()))
            .collect()
    }

    fn filter(column: &str, operator: FilterOperator, value: &str) -> TableFilter {
        TableFilter {
            column: column.to_string(),
            operator,
            value: value.to_string(),
        }
    }

    fn params(is_ssl_enabled: bool, should_reject_unauthorized: bool) -> ConnectionParams {
        ConnectionParams {
            engine: "postgresql".to_string(),
            ssh: SshSettings::default(),
            cassandra: Default::default(),
            ssh_secret: String::new(),
            host: "localhost".to_string(),
            port: 5432,
            user: "postgres".to_string(),
            password: String::new(),
            database: String::new(),
            is_ssl_enabled,
            should_reject_unauthorized,
            is_read_only: false,
        }
    }

    #[test]
    fn quotes_identifiers_and_escapes_quotes() {
        assert_eq!(quote_identifier("users"), "\"users\"");
        assert_eq!(quote_identifier("we\"ird"), "\"we\"\"ird\"");
    }

    #[test]
    fn detects_row_returning_statements() {
        assert!(is_row_returning("SELECT 1"));
        assert!(is_row_returning("  with x as (select 1) select * from x"));
        assert!(is_row_returning("(select 1) union (select 2)"));
        assert!(is_row_returning("EXPLAIN select 1"));
        assert!(is_row_returning("insert into t values (1) returning id"));
    }

    #[test]
    fn detects_statements_without_rows() {
        assert!(!is_row_returning("update t set a = 1"));
        assert!(!is_row_returning("DELETE FROM t"));
        assert!(!is_row_returning("create table t (id int)"));
        assert!(!is_row_returning(""));
    }

    #[test]
    fn ignores_missing_filter() {
        let clause = build_filter_clause(None, &typed(&["id"])).unwrap();

        assert_eq!(clause.sql, "");
        assert_eq!(clause.bind, None);
    }

    #[test]
    fn ignores_filter_without_column() {
        let clause = build_filter_clause(
            Some(&filter("", FilterOperator::Equals, "1")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, "");
    }

    #[test]
    fn rejects_unknown_filter_column() {
        let result = build_filter_clause(
            Some(&filter("nope", FilterOperator::Equals, "1")),
            &typed(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn builds_equals_clause_with_bound_value() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::Equals, "7")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE \"id\"::text = $1");
        assert_eq!(clause.bind, Some(FilterBind::Text("7".to_string())));
    }

    #[test]
    fn builds_is_null_clause_without_bind() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::IsNull, "")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE \"id\" IS NULL");
        assert_eq!(clause.bind, None);
    }

    #[test]
    fn builds_not_equals_and_like_clauses() {
        let not_equals = build_filter_clause(
            Some(&filter("id", FilterOperator::NotEquals, "7")),
            &typed(&["id"]),
        )
        .unwrap();
        let not_ilike = build_filter_clause(
            Some(&filter("id", FilterOperator::NotIlike, "a%")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(not_equals.sql, " WHERE \"id\"::text <> $1");
        assert_eq!(not_ilike.sql, " WHERE \"id\"::text NOT ILIKE $1");
    }

    #[test]
    fn casts_comparison_to_the_column_type() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::GreaterThanOrEqual, "10")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE \"id\" >= $1::integer");
    }

    #[test]
    fn splits_in_list_values() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::In, " 1, 2 ,,3 ")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE \"id\"::text = ANY($1)");
        assert_eq!(
            clause.bind,
            Some(FilterBind::List(vec!["1".into(), "2".into(), "3".into()]))
        );
    }

    #[test]
    fn rejects_empty_in_list() {
        let result = build_filter_clause(
            Some(&filter("id", FilterOperator::NotIn, " , ")),
            &typed(&["id"]),
        );

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn builds_is_not_null_clause() {
        let clause = build_filter_clause(
            Some(&filter("id", FilterOperator::IsNotNull, "")),
            &typed(&["id"]),
        )
        .unwrap();

        assert_eq!(clause.sql, " WHERE \"id\" IS NOT NULL");
    }

    #[test]
    fn builds_order_clause_on_the_original_column() {
        let sort = TableSort {
            column: "id".to_string(),
            is_descending: true,
        };

        let clause = build_order_clause("public", "users", Some(&sort), &names(&["id"]));

        assert_eq!(
            clause.unwrap_or_default(),
            " ORDER BY \"public\".\"users\".\"id\" DESC"
        );
    }

    #[test]
    fn rejects_order_on_unknown_column() {
        let sort = TableSort {
            column: "x\"; drop table users; --".to_string(),
            is_descending: false,
        };

        let clause = build_order_clause("public", "users", Some(&sort), &names(&["id"]));

        assert!(clause.is_err());
    }

    #[test]
    fn builds_select_with_extra_row_for_has_more() {
        let sql = build_select_sql(
            "public",
            "users",
            &names(&["id", "name"]),
            "",
            "",
            1000,
            2000,
        );

        assert_eq!(
            sql,
            "SELECT \"id\"::text AS \"id\", \"name\"::text AS \"name\" FROM \"public\".\"users\" LIMIT 1001 OFFSET 2000"
        );
    }

    #[test]
    fn picks_ssl_mode_from_params() {
        assert!(matches!(ssl_mode(&params(false, true)), PgSslMode::Prefer));
        assert!(matches!(ssl_mode(&params(true, true)), PgSslMode::VerifyCa));
        assert!(matches!(ssl_mode(&params(true, false)), PgSslMode::Require));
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
    fn turns_empty_value_into_null_for_nullable_non_text_columns() {
        assert_eq!(
            normalize_value(Some(""), &column("age", "integer", true)),
            None
        );
        assert_eq!(normalize_value(None, &column("name", "text", true)), None);
    }

    #[test]
    fn keeps_empty_string_for_text_or_required_columns() {
        assert_eq!(
            normalize_value(Some(""), &column("name", "character varying(255)", true)),
            Some(String::new())
        );
        assert_eq!(
            normalize_value(Some(""), &column("age", "integer", false)),
            Some(String::new())
        );
        assert_eq!(
            normalize_value(Some("7"), &column("age", "integer", true)),
            Some("7".to_string())
        );
    }

    #[test]
    fn builds_update_with_cast_and_composite_key() {
        let sql = build_update_sql(
            "public",
            "users",
            &column("name", "character varying(255)", true),
            &["id", "tenant"],
        );

        assert_eq!(
            sql,
            "UPDATE \"public\".\"users\" SET \"name\" = $1::character varying(255) WHERE \"id\"::text = $2 AND \"tenant\"::text = $3"
        );
    }

    #[test]
    fn builds_count_sql() {
        assert_eq!(
            build_count_sql("public", "users", ""),
            "SELECT COUNT(*) FROM \"public\".\"users\""
        );
    }

    #[test]
    fn builds_delete_with_composite_key() {
        assert_eq!(
            build_delete_sql("public", "users", &["id", "tenant"]),
            "DELETE FROM \"public\".\"users\" WHERE \"id\"::text = $1 AND \"tenant\"::text = $2"
        );
    }

    #[test]
    fn builds_ddl_with_primary_key() {
        let columns = vec![
            ColumnInfo {
                name: "id".to_string(),
                type_name: "integer".to_string(),
                is_nullable: false,
                default_value: Some("nextval('seq')".to_string()),
                comment: None,
                is_primary: true,
            },
            ColumnInfo {
                name: "name".to_string(),
                type_name: "text".to_string(),
                is_nullable: true,
                default_value: None,
                comment: None,
                is_primary: false,
            },
        ];

        let ddl = build_ddl("public", "users", &columns);

        assert_eq!(
            ddl,
            "CREATE TABLE \"public\".\"users\" (\n  \"id\" integer NOT NULL DEFAULT nextval('seq'),\n  \"name\" text,\n  PRIMARY KEY (\"id\")\n);"
        );
    }

    #[test]
    fn builds_insert_with_explicit_columns() {
        let id = column("id", "int4", false);
        let name = column("name", "text", true);

        assert_eq!(
            build_insert_sql("public", "users", &[&id, &name]),
            "INSERT INTO \"public\".\"users\" (\"id\", \"name\") VALUES ($1::int4, $2::text)"
        );
    }

    #[test]
    fn builds_insert_with_only_defaults() {
        assert_eq!(
            build_insert_sql("public", "users", &[]),
            "INSERT INTO \"public\".\"users\" DEFAULT VALUES"
        );
    }
}
