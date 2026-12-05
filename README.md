<p align="center">
  <img src="src/assets/logo.svg" alt="Lume Menta" width="96" height="96" />
</p>

<h1 align="center">Lume Menta</h1>

<p align="center">
  Um cliente de banco de dados leve, bonito e de código aberto.<br />
  A alternativa gratuita para quem não quer pagar por uma ferramenta de banco de dados.
</p>

<p align="center">
  <a href="README.en.md">🇺🇸 English</a> · <b>🇧🇷 Português</b>
</p>

<p align="center">
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" />
  <img alt="Rust" src="https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind-v4-06B6D4?logo=tailwindcss&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-suportado-4169E1?logo=postgresql&logoColor=white" />
  <img alt="Plataformas" src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-lightgrey" />
</p>

---

## 🌿 O que é

O Lume Menta é um cliente de banco de dados para desktop. Ele nasceu de uma vontade simples: ter uma ferramenta boa para consultar e editar dados sem depender de software pago e sem ficar esperando um app pesado abrir.

Ele é feito com Tauri, então é pequeno e rápido, e usa Rust por baixo para falar com o banco. A interface é em React, com tema escuro e claro, e foi pensada para ser agradável de usar o dia inteiro.

O projeto é de código aberto e gratuito. A ideia é ser uma alternativa livre às ferramentas pagas do mercado, feita pela comunidade e para a comunidade.

> Por enquanto o PostgreSQL é o único banco que conecta de verdade. MySQL, SQL Server, SQLite, MongoDB e Redis já aparecem na hora de criar uma conexão, mas os drivers ainda estão a caminho.

## ✨ O que já dá pra fazer

- 🔌 Salvar conexões com cor, etiquetas (Produção, Desenvolvimento ou as suas) e modo somente leitura
- 🔐 Senhas guardadas no cofre do sistema operacional, nunca em arquivo
- 🛡️ Conexão com TLS/SSL e túnel SSH (por senha ou chave privada)
- 📋 Explorar tabelas com paginação de 100 linhas e filtros com 14 operadores
- ✏️ Editar células com dois cliques, ver o SQL das alterações e aplicar tudo de uma vez
- 🖱️ Selecionar linhas, colunas ou células arrastando e copiar como JSON, Markdown, SQL ou texto
- 🧾 Ver qualquer linha em JSON
- 💻 Editor SQL com destaque de sintaxe, execução do trecho selecionado e cancelamento de consultas longas
- 🧱 Ver a estrutura da tabela (colunas, índices, relações e gatilhos) e copiar o CREATE TABLE
- 🗺️ Diagrama de relações entre tabelas
- 🌗 Tema escuro e claro

## 📦 Requisitos

Para rodar o projeto a partir do código você precisa de:

- [Node.js](https://nodejs.org) 20 ou mais novo (com npm)
- [Rust](https://www.rust-lang.org/tools/install) (versão estável, instalada com o `rustup`)
- As dependências do Tauri para o seu sistema:
  - **Windows:** Microsoft C++ Build Tools (carga "Desenvolvimento para desktop com C++") e o WebView2, que já vem no Windows 10 e 11
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`)
  - **Linux:** `webkit2gtk`, `libssl`, `libgtk-3` e afins. A lista completa por distro está em [tauri.app/start/prerequisites](https://tauri.app/start/prerequisites/)

## 🚀 Como rodar

Clone o repositório e instale as dependências:

```bash
git clone https://github.com/ogabrielalves/lume-menta.git
cd lume-menta
npm install
```

### Modo desenvolvimento

```bash
npm run tauri dev
```

Isso sobe o front com hot reload e abre a janela do app. Na primeira vez o Rust compila tudo do zero e demora alguns minutos. Depois disso fica bem mais rápido.

Se quiser só a interface no navegador (sem falar com o banco), use `npm run dev`.

### Build do front

```bash
npm run build
```

Roda a checagem de tipos do TypeScript e gera os arquivos finais em `dist/`.

### Gerar o executável

```bash
npm run tauri build
```

O Tauri compila o app em modo release e cria os instaladores do seu sistema. Eles ficam em `src-tauri/target/release/bundle/`:

| Sistema | O que sai |
| --- | --- |
| Windows | `.msi` e `.exe` (instalador NSIS) |
| macOS | `.app` e `.dmg` |
| Linux | `.deb`, `.rpm` e `.AppImage` |

O executável sem instalador fica em `src-tauri/target/release/`.

## 🧪 Qualidade e testes

```bash
npm run lint          # ESLint
npm run format:check  # Prettier
npm run test          # testes do front (Vitest)
cargo test --manifest-path src-tauri/Cargo.toml   # testes do Rust
```

Os tipos TypeScript em `src/types/generated/` são gerados a partir do Rust. Se você mudar uma struct exportada, rode `npm run types` e versione o resultado. Não edite esses arquivos na mão.

## 🗂️ Como o projeto é organizado

```
src/          front em React + TypeScript (Atomic Design)
src-tauri/    backend em Rust (commands, services e drivers)
```

Os padrões de código de cada lado estão em `src/AGENT.md` e `src-tauri/AGENT.md`. Vale ler antes de contribuir.

## 🤝 Quer ajudar?

Issues, ideias e pull requests são muito bem-vindos. Drivers para outros bancos são a contribuição que mais ajuda agora. Abra uma issue contando o que você quer fazer e a gente conversa.

---