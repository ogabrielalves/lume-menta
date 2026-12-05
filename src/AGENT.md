# Frontend — Padrões do Projeto

Cliente de banco de dados inspirado no Beekeeper Studio. Frontend em React + TypeScript, rodando dentro do Tauri e falando com o backend Rust via `invoke`.

## Stack

- React + TypeScript (strict) + Vite
- Tailwind para estilos
- Zustand para estado global
- TanStack Virtual para tabelas grandes
- Vitest para testes

Não adicionar bibliotecas novas sem necessidade clara.

## Princípios

- Simples primeiro. Não criar abstração "para o futuro".
- Só extrair componente, hook ou util quando houver reuso real ou o arquivo ficar difícil de ler.
- Código em inglês. Textos exibidos ao usuário em português.
- Sem comentários no código. Nomes claros e funções pequenas substituem comentários. Única exceção: workaround de bug externo, em uma linha.
- Sem `any`.

## Estrutura

```
src/
├── components/
│   ├── particles/
│   ├── atoms/
│   ├── molecules/
│   ├── organisms/
│   └── templates/
├── pages/
├── hooks/
├── services/
├── stores/
├── types/
│   └── generated/     # gerado pelo Rust, não editar
└── utils/
```

## Atomic Design

`components/` contém apenas componentes reutilizáveis e sem regra de negócio. Tudo que é específico de uma tela fica em `pages/`.

| Nível    | O que é                        | Exemplos                                          |
| -------- | ------------------------------ | ------------------------------------------------- |
| Particle | Peça visual mínima, sem estado | `Icon`, `Divider`, `ColorDot`                     |
| Atom     | Elemento básico                | `Button`, `Input`, `Checkbox`, `Badge`, `Spinner` |
| Molecule | Combinação pequena de átomos   | `SearchInput`, `FormField`, `TabItem`             |
| Organism | Bloco de UI completo           | `DataTable`, `SqlEditor`, `Sidebar`, `Modal`      |
| Template | Layout com slots, sem dados    | `WorkspaceLayout`, `SplitPaneLayout`              |
| Page     | Tela real, com dados e regra   | `ConnectionsPage`, `QueryPage`                    |

Regras:

- Um nível só importa do mesmo nível ou de um inferior.
- Nada em `components/` chama `services/` ou `stores/`. Tudo chega por props.
- Nada em `components/` conhece o domínio: `DataTable`, não `UsersTable`.
- Componente usado em uma tela só fica em `pages/<Tela>/`.
- Na dúvida entre dois níveis, escolher o menor.

Estrutura de um componente:

```
components/atoms/Button/
├── Button.tsx
└── index.ts
```

- Um componente por arquivo.
- Export nomeado, sem `export default`.
- Props com `type` e nome `<Componente>Props`.

## Nomenclatura

- Componentes: `PascalCase`
- Hooks: `useAlgo`
- Funções e variáveis: `camelCase`
- Constantes: `UPPER_SNAKE_CASE`
- Handlers: `handleAlgo` dentro do componente, `onAlgo` nas props

### Booleanos como pergunta

Todo booleano (variável, prop, estado) começa com `is`, `has`, `should`, `can` ou `was`.

```tsx
const [isOpened, setIsOpened] = useState(false);
const hasError = errors.length > 0;
const shouldShowEmptyState = rows.length === 0 && !isLoading;
```

Evitar: `open`, `loading`, `error`, `visible`.

## Condicionais

Nunca escrever expressão direto dentro do `if`. Extrair para variável com nome descritivo.

Evitar:

```tsx
if (user && user.connections.length > 0 && !isLoading) {
}
```

Preferir:

```tsx
const hasConnections = user && user.connections.length > 0;
const shouldRenderList = hasConnections && !isLoading;

if (shouldRenderList) {
}
```

Vale também para ternários e renderização condicional no JSX.

Preferir early return a aninhamento:

```tsx
const isMissingConnection = !connection;

if (isMissingConnection) {
  return <EmptyState message="Nenhuma conexão selecionada" />;
}
```

## Comunicação com o backend

- Todo `invoke` fica em `services/`. Componentes e páginas nunca chamam `invoke` direto.
- Tipos de dados vindos do Rust ficam em `types/generated/` e são gerados automaticamente. Nunca reescrever esses tipos à mão.

```ts
import type { QueryResult } from "@/types/generated/QueryResult";

export async function executeQuery(connectionId: string, sql: string): Promise<QueryResult> {
  return invoke("execute_query", { connectionId, sql });
}
```

## Estados de carregamento, erro e vazio

Toda tela que busca dados trata os três estados, sempre na mesma ordem:

```tsx
const hasNoRows = rows.length === 0;

if (isLoading) return <Spinner />;
if (error) return <ErrorMessage message={error} />;
if (hasNoRows) return <EmptyState />;

return <DataTable rows={rows} />;
```

Os componentes `Spinner`, `ErrorMessage` e `EmptyState` são os mesmos em todo o app.

## Estado

- `useState` por padrão.
- Zustand apenas para o que é compartilhado entre telas: conexões, abas abertas, tema.
- Uma store por assunto (`connectionStore`, `tabStore`). Sem store gigante.
- Não usar `useEffect` para calcular valores que podem ser derivados no render.

## Performance

- Resultados de query sempre renderizados com tabela virtualizada.
- Nunca renderizar todas as linhas de uma vez.
- Queries longas mostram botão de cancelar enquanto rodam.

## Estilo

- Tailwind direto no JSX.
- Variações de componente via props (`variant`, `size`), não via classes passadas de fora.
- Cores e espaçamentos vêm do tema do Tailwind, sem valores soltos como `#3a3a3a` ou `13px`.

## Testes

- Testar `utils/` e `hooks/` com regra.
- Componentes visuais não precisam de teste.

## Qualidade

- ESLint e Prettier sem erros antes de considerar a tarefa pronta.
- Sem `console.log` esquecido.

## Evitar

- Comentários no código
- Componentes cheios de props opcionais "por precaução"
- Pastas ou camadas sem necessidade
- Regra de negócio em `components/`
- Tipos do backend escritos à mão
