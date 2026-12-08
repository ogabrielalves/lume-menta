use std::collections::BTreeSet;

use crate::models::{ColumnInfo, Diagram, DiagramColumn, DiagramTable, Relation};

const MAX_DIAGRAM_NEIGHBORS: usize = 11;

pub fn table_names(focus_table: &str, relations: &[Relation]) -> Vec<String> {
    let neighbors: BTreeSet<&str> = relations
        .iter()
        .flat_map(|relation| [relation.from_table.as_str(), relation.to_table.as_str()])
        .filter(|name| *name != focus_table)
        .collect();

    std::iter::once(focus_table)
        .chain(neighbors.into_iter().take(MAX_DIAGRAM_NEIGHBORS))
        .map(str::to_string)
        .collect()
}

pub fn diagram_table(
    name: String,
    columns: Vec<ColumnInfo>,
    outgoing: Vec<Relation>,
) -> DiagramTable {
    let foreign_columns: BTreeSet<String> = outgoing
        .into_iter()
        .map(|relation| relation.from_column)
        .collect();

    let columns = columns
        .into_iter()
        .map(|column| DiagramColumn {
            is_foreign: foreign_columns.contains(&column.name),
            name: column.name,
            type_name: column.type_name,
            is_primary: column.is_primary,
        })
        .collect();

    DiagramTable { name, columns }
}

pub fn build(
    focus_table: &str,
    tables: Vec<DiagramTable>,
    mut relations: Vec<Relation>,
) -> Diagram {
    let is_shown = |name: &str| tables.iter().any(|table| table.name == name);
    let mut seen: BTreeSet<(String, String, String)> = BTreeSet::new();

    relations.retain(|relation| {
        let is_visible = is_shown(&relation.from_table) && is_shown(&relation.to_table);
        let key = (
            relation.name.clone(),
            relation.from_table.clone(),
            relation.from_column.clone(),
        );

        is_visible && seen.insert(key)
    });

    Diagram {
        focus_table: focus_table.to_string(),
        tables,
        relations,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn relation(name: &str, from_table: &str, to_table: &str) -> Relation {
        Relation {
            name: name.to_string(),
            from_table: from_table.to_string(),
            from_column: "id".to_string(),
            to_table: to_table.to_string(),
            to_column: "id".to_string(),
        }
    }

    fn table(name: &str) -> DiagramTable {
        DiagramTable {
            name: name.to_string(),
            columns: Vec::new(),
        }
    }

    #[test]
    fn puts_the_focus_table_first_and_limits_neighbors() {
        let relations: Vec<Relation> = (0..20)
            .map(|index| relation("fk", "books", &format!("t{index:02}")))
            .collect();

        let names = table_names("books", &relations);

        assert_eq!(names[0], "books");
        assert_eq!(names.len(), 1 + MAX_DIAGRAM_NEIGHBORS);
    }

    #[test]
    fn keeps_each_visible_relation_once() {
        let relations = vec![
            relation("fk_author", "books", "authors"),
            relation("fk_author", "books", "authors"),
            relation("fk_hidden", "books", "hidden"),
        ];

        let diagram = build("books", vec![table("books"), table("authors")], relations);

        assert_eq!(diagram.relations.len(), 1);
        assert_eq!(diagram.relations[0].name, "fk_author");
    }
}
