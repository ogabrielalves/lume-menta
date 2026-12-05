<p align="center">
  <img src="src/assets/logo.svg" alt="Lume Menta" width="96" height="96" />
</p>

<h1 align="center">Lume Menta</h1>

<p align="center">
  A lightweight, good-looking, open source database client.<br />
  The free alternative for anyone who does not want to pay for a database tool.
</p>

<p align="center">
  <b>🇺🇸 English</b> · <a href="README.md">🇧🇷 Português</a>
</p>

<p align="center">
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" />
  <img alt="Rust" src="https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind-v4-06B6D4?logo=tailwindcss&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-supported-4169E1?logo=postgresql&logoColor=white" />
  <img alt="Platforms" src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-lightgrey" />
</p>

---

## 🌿 What it is

Lume Menta is a desktop database client. It started from a simple wish: a good tool to browse and edit data that does not depend on paid software and does not take forever to open.

It is built with Tauri, so it is small and fast, and it uses Rust under the hood to talk to the database. The interface is React, with dark and light themes, and it is meant to be pleasant to use all day.

The project is free and open source. The goal is to be a community-driven alternative to the paid database tools out there.

> For now PostgreSQL is the only database that actually connects. MySQL, SQL Server, SQLite, MongoDB and Redis already show up when you create a connection, but their drivers are still on the way.

## ✨ What you can do today

- 🔌 Save connections with a color, tags (Production, Development or your own) and read-only mode
- 🔐 Passwords stored in the operating system keyring, never in a file
- 🛡️ TLS/SSL connections and SSH tunnels (password or private key)
- 📋 Browse tables with 100-row pagination and filters with 14 operators
- ✏️ Edit cells with a double click, preview the SQL of your changes and apply everything at once
- 🖱️ Select rows, columns or cells by dragging and copy as JSON, Markdown, SQL or plain text
- 🧾 View any row as JSON
- 💻 SQL editor with syntax highlighting, run-selection and cancellation for long queries
- 🧱 Table structure (columns, indexes, relations and triggers) and copy the CREATE TABLE
- 🗺️ Relationship diagram between tables
- 🌗 Dark and light themes

## 📦 Requirements

To run the project from source you need:

- [Node.js](https://nodejs.org) 20 or newer (with npm)
- [Rust](https://www.rust-lang.org/tools/install) (stable, installed with `rustup`)
- The Tauri dependencies for your system:
  - **Windows:** Microsoft C++ Build Tools ("Desktop development with C++" workload) and WebView2, which already ships with Windows 10 and 11
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`)
  - **Linux:** `webkit2gtk`, `libssl`, `libgtk-3` and friends. The full list per distro is at [tauri.app/start/prerequisites](https://tauri.app/start/prerequisites/)

## 🚀 Getting started

Clone the repository and install the dependencies:

```bash
git clone https://github.com/ogabrielalves/lume-menta.git
cd lume-menta
npm install
```

### Development mode

```bash
npm run tauri dev
```

This starts the front end with hot reload and opens the app window. The first run compiles all the Rust code from scratch and takes a few minutes. After that it is much faster.

If you only want the interface in the browser (with no database access), use `npm run dev`.

### Building the front end

```bash
npm run build
```

It runs the TypeScript type check and writes the final files to `dist/`.

### Building the executable

```bash
npm run tauri build
```

Tauri compiles the app in release mode and creates the installers for your system. They end up in `src-tauri/target/release/bundle/`:

| System | Output |
| --- | --- |
| Windows | `.msi` and `.exe` (NSIS installer) |
| macOS | `.app` and `.dmg` |
| Linux | `.deb`, `.rpm` and `.AppImage` |

The bare executable, without an installer, is in `src-tauri/target/release/`.

## 🧪 Quality and tests

```bash
npm run lint          # ESLint
npm run format:check  # Prettier
npm run test          # front end tests (Vitest)
cargo test --manifest-path src-tauri/Cargo.toml   # Rust tests
```

The TypeScript types in `src/types/generated/` are generated from Rust. If you change an exported struct, run `npm run types` and commit the result. Do not edit those files by hand.

## 🗂️ Project layout

```
src/          React + TypeScript front end (Atomic Design)
src-tauri/    Rust backend (commands, services and drivers)
```

The coding standards for each side live in `src/AGENT.md` and `src-tauri/AGENT.md`. Worth a read before contributing.

## 🤝 Want to help?

Issues, ideas and pull requests are very welcome. Drivers for other databases are the contribution that helps the most right now. Open an issue telling us what you would like to work on and we will talk.

---

<p align="center">Made with care and a good amount of coffee ☕</p>
