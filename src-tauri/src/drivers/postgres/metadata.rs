use sqlx::PgPool;

use super::QUOTE;
use crate::drivers::relational::diagram;
use crate::drivers::relational::schema::{
    sort_objects, to_relations, RelationDirection, RelationRow,
};
use crate::error::AppError;
use crate::models::{
    ColumnInfo, Diagram, IndexInfo, Relation, SchemaObject, TableStructure, TriggerInfo,
};

const VIEW_KINDS: [&str; 2] = ["v", "m"];

const OBJECTS_SQL: &str = "select c.relname::text, c.relkind::text from pg_class c \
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
    where n.nspname = $1 and not t.tgisinternal";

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

pub async fn server_version(pool: &PgPool) -> Result<String, AppError> {
    let version: String = sqlx::query_scalar("select version()")
        .fetch_one(pool)
        .await?;

    Ok(version)
}

pub async fn database_size(pool: &PgPool) -> Result<u64, AppError> {
    let size: i64 = sqlx::query_scalar("select pg_database_size(current_database())")
        .fetch_one(pool)
        .await?;

    Ok(u64::try_from(size).unwrap_or_default())
}

pub async fn list_objects(pool: &PgPool, schema: &str) -> Result<Vec<SchemaObject>, AppError> {
    let rows: Vec<(String, String)> = sqlx::query_as(OBJECTS_SQL)
        .bind(schema)
        .fetch_all(pool)
        .await?;

    Ok(sort_objects(rows, &VIEW_KINDS))
}

pub async fn load_columns(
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

    Ok(to_relations(rows))
}

pub async fn describe_table(
    pool: &PgPool,
    schema: &str,
    table: &str,
) -> Result<TableStructure, AppError> {
    let columns = load_columns(pool, schema, table).await?;

    let index_rows: Vec<(String, String, bool, bool)> = sqlx::query_as(INDEXES_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    let trigger_rows: Vec<(String, String)> = sqlx::query_as(TRIGGERS_SQL)
        .bind(schema)
        .bind(table)
        .fetch_all(pool)
        .await?;

    let relations = load_relations(pool, schema, table, RelationDirection::Outgoing).await?;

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

pub async fn get_table_ddl(pool: &PgPool, schema: &str, table: &str) -> Result<String, AppError> {
    let columns = load_columns(pool, schema, table).await?;

    Ok(build_ddl(schema, table, &columns))
}

pub async fn get_diagram(pool: &PgPool, schema: &str, table: &str) -> Result<Diagram, AppError> {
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

fn build_ddl(schema: &str, table: &str, columns: &[ColumnInfo]) -> String {
    let mut lines: Vec<String> = columns
        .iter()
        .map(|column| {
            let mut line = format!("  {} {}", QUOTE.identifier(&column.name), column.type_name);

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
        .map(|column| QUOTE.identifier(&column.name))
        .collect();
    let has_primary_key = !primary_columns.is_empty();

    if has_primary_key {
        lines.push(format!("  PRIMARY KEY ({})", primary_columns.join(", ")));
    }

    format!(
        "CREATE TABLE {} (\n{}\n);",
        QUOTE.qualified(schema, table),
        lines.join(",\n")
    )
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
