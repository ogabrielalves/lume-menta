# Lume Menta

Cliente de banco de dados desktop, leve e gratuito. Tauri v2 + React/TypeScript no front, Rust (sqlx) no back. Hoje suporta PostgreSQL; MySQL, SQLite e MongoDB entram depois.

Textos mostrados ao usuário em português. Código em inglês.

## Padrões

Siga estes dois documentos em todo código novo ou alterado:

@src/AGENT.md
@src-tauri/AGENT.md

## Comandos

- `npm run tauri dev`: roda o app em modo desenvolvimento
- `npm run lint` e `npm run format:check`: ESLint e Prettier
- `npm run test`: testes do front (Vitest)
- `npm run types`: regenera `src/types/generated/` a partir do Rust (ts-rs)
- `cargo fmt`, `cargo clippy` e `cargo test` dentro de `src-tauri/`

## Fluxo de tipos

Os tipos TypeScript em `src/types/generated/` são gerados pelo Rust. Mudou uma struct exportada com `#[ts(export)]`: rode `npm run types` e versione o resultado. Nunca editar esses arquivos à mão.
