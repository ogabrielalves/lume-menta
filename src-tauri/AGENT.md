# Backend — Padrões do Projeto

Backend em Rust (Tauri) de um cliente de banco de dados inspirado no Beekeeper Studio. Responsável por conexões, execução de queries e leitura de metadados.

## Stack

- `tokio` para async
- `sqlx` para Postgres, MySQL e SQLite
- `serde` para serialização
- `thiserror` para erros
- `async-trait` para a trait de driver
- `ts-rs` para gerar os tipos TypeScript
- `keyring` para guardar senhas
- `tracing` para logs

Não adicionar dependências sem necessidade clara.

## Princípios

- Simples primeiro. Sem traits, generics ou camadas sem uso real.
- Código direto e legível acima de soluções "espertas".
- Código em inglês. Mensagens de erro para o usuário em português.
- Sem comentários no código. Única exceção: workaround de bug externo, em uma linha.

## Estrutura

```
src/
├── main.rs
├── commands/        # handlers do Tauri, camada fina
├── services/        # regra de negócio
├── drivers/
│   ├── mod.rs       # trait DatabaseDriver e escolha do driver
│   ├── common.rs    # o que todos os bancos usam (aspas, listas, chave primária)
│   ├── relational/  # o que os bancos SQL via sqlx dividem
│   ├── postgres/
│   ├── mysql/
│   └── cassandra/
├── models/          # structs compartilhadas
├── state.rs
└── error.rs
```

Fluxo: `commands` → `services` → `drivers`.

- **commands**: recebem os dados, chamam o service e retornam. Sem lógica.
- **services**: validação, regras e orquestração.
- **drivers**: falam com o banco.

## Trait de driver

Única abstração planejada, porque cada banco é diferente:

```rust
#[async_trait]
pub trait DatabaseDriver: Send + Sync {
    async fn connect(&mut self) -> Result<(), AppError>;
    async fn execute_query(&self, sql: &str, limit: usize) -> Result<QueryResult, AppError>;
    async fn list_tables(&self) -> Result<Vec<Table>, AppError>;
    async fn list_columns(&self, table: &str) -> Result<Vec<Column>, AppError>;
}
```

Cada banco é uma pasta em `drivers/`, sempre com os mesmos arquivos:

- `mod.rs`: a struct do driver e o `impl DatabaseDriver`, que só repassa para os outros arquivos.
- `connection.rs`: abrir a conexão.
- `query.rs`: executar SQL livre e converter os valores.
- `table_data.rs`: ler e contar linhas da tabela, com filtro, ordem e paginação.
- `metadata.rs`: objetos, estrutura, DDL e diagrama.
- `mutations.rs`: inserir, atualizar e excluir linhas.
- `integration_tests.rs`: testes contra um servidor real.

Arquivos a mais só quando o banco precisar (o Cassandra tem `tls.rs`, `errors.rs`, `results.rs` e `values.rs`).

Para adicionar um banco novo, crie a pasta, implemente a trait e reaproveite `common.rs` e, se for SQL via sqlx, `relational/`. Código comum recebe por parâmetro o que muda entre bancos (o caractere de aspas, os prefixos de tipo texto), sem traits novas.

## Commands

```rust
#[tauri::command]
pub async fn execute_query(
    state: State<'_, AppState>,
    connection_id: String,
    sql: String,
) -> Result<QueryResult, AppError> {
    query_service::execute(&state, &connection_id, &sql).await
}
```

Nome sempre com verbo: `execute_query`, `list_tables`, `open_connection`, `cancel_query`.

## Erros

- Um único `AppError` em `error.rs`, com `thiserror` e `Serialize`.
- Toda função que pode falhar retorna `Result<T, AppError>`.
- Sem `unwrap()` e `expect()` fora de testes.
- Propagar com `?`.

```rust
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Falha ao conectar: {0}")]
    Connection(String),
    #[error("Erro na query: {0}")]
    Query(String),
    #[error("Conexão não encontrada")]
    ConnectionNotFound,
    #[error("Query cancelada")]
    Cancelled,
}
```

## Nomenclatura

- Funções, variáveis e módulos: `snake_case`
- Structs, enums e traits: `PascalCase`
- Constantes: `UPPER_SNAKE_CASE`

### Booleanos como pergunta

Todo booleano (variável, campo, função) começa com `is_`, `has_`, `should_`, `can_` ou `was_`.

```rust
let is_connected = pool.is_some();
let has_rows = !result.rows.is_empty();

pub fn is_read_only(sql: &str) -> bool {}
```

Evitar: `connected`, `active`, `valid`, `ok`.

## Condicionais

Nunca escrever expressão direto dentro do `if`. Extrair para variável.

Evitar:

```rust
if connection.pool.is_some() && !sql.trim().is_empty() {}
```

Preferir:

```rust
let is_connected = connection.pool.is_some();
let has_query = !sql.trim().is_empty();
let can_execute = is_connected && has_query;

if can_execute {}
```

Vale também para `while` e guards de `match`.

Preferir early return:

```rust
let is_connected = pool.is_some();

if !is_connected {
    return Err(AppError::ConnectionNotFound);
}
```

## Tipos compartilhados com o frontend

Toda struct enviada ao frontend deriva `TS` e é exportada para `src/types/generated/` (na raiz do projeto). O destino é definido uma vez em `src-tauri/.cargo/config.toml` (`TS_RS_EXPORT_DIR`), então basta `#[ts(export)]`:

```rust
#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct QueryResult {
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<serde_json::Value>>,
    pub has_more: bool,
}
```

Mudou a struct, rode `npm run types` para regenerar. O frontend nunca escreve esses tipos à mão.

- Structs enviadas ao frontend usam `#[serde(rename_all = "camelCase")]`.
- Campos `u64`/`i64` levam `#[ts(type = "number")]`, porque o JSON os entrega como número.

## Segurança

- Senhas de conexão ficam no keychain do sistema via `keyring`, nunca em arquivo ou banco local.
- Nunca logar senha, connection string completa ou dados de resultado de query.
- O arquivo de configuração de conexões guarda apenas host, porta, usuário, banco e um id para buscar a senha no keychain.

## Resultados grandes

- Toda query tem limite de linhas (padrão `DEFAULT_ROW_LIMIT = 1000`).
- O resultado informa `has_more` para o frontend pedir a próxima página.
- Nunca carregar o resultado inteiro na memória sem limite.

## Cancelamento de query

- Toda query em execução recebe um id e um `CancellationToken` (`tokio_util`), guardado no estado.
- A execução roda com `tokio::select!` entre a query e o token.
- O comando `cancel_query` dispara o token e retorna `AppError::Cancelled` para quem esperava.
- Se o banco suportar cancelamento nativo (ex: `pg_cancel_backend` no Postgres), o driver usa também.

## Estado

- `AppState` em `state.rs`, registrado com `tauri::Builder::manage`.
- Conexões em `tokio::sync::Mutex<HashMap<String, Arc<dyn DatabaseDriver>>>`. O `Arc` permite clonar o driver, soltar o lock e só então executar a query.
- Queries em execução em um `HashMap<String, CancellationToken>` separado.
- Sem variáveis estáticas para estado.
- Segurar o lock o menor tempo possível. Nunca manter o lock durante uma query.

## Logs

- `tracing` com níveis `error`, `warn` e `info`.
- Logar falhas de conexão e erros inesperados, sem dados sensíveis.

## Testes

- Testar `services/` e funções puras (`is_read_only`, parsing etc.).
- Drivers podem ter testes de integração com SQLite em memória.
- Não testar commands.

## Qualidade

- `cargo fmt` aplicado.
- `cargo clippy` sem warnings.
- Evitar `clone()` desnecessário; preferir referência quando for simples.

## Evitar

- Comentários no código
- `unwrap()` e `expect()` fora de testes
- Traits ou generics "para o futuro"
- Padrões pesados (Repository, Clean Architecture completa, DDD)
- Regra de negócio em `commands/`
- Dados sensíveis em logs