# Repository Guidelines

## Project Structure & Modules

Finora is a dependency-free browser app. The root-level `index.html` and `Finora.html` provide the UI; `app.js`, `views.js`, `overview.js`, `holdings.js`, `editor.js`, `charts.js`, `model.js`, `storage.js`, `shared.js`, and `numeric-input.js` contain app behavior. CSS is split across `style.css`, `responsive.css`, `design.css`, `holdings.css`, and `editor.css`. `build.cjs` packages the source into the distributable HTML. Tests live beside their modules as `*.test.cjs`.

## Build, Test & Development

- `node build.cjs` rebuilds the packaged HTML after source edits.
- `node --test *.test.cjs` runs the Node.js built-in test suite.
- `node server.cjs` serves the app locally at `http://127.0.0.1:4173/`; pass a port as the third process argument to override it.

Run commands from the repository root. Node.js is the only runtime dependency; there is no package manifest or separate install step.

## Coding Style & Naming

Use two spaces for JavaScript and CSS indentation. Keep browser modules in plain JavaScript and server/build/test scripts in CommonJS `.cjs` files. Use lowercase kebab-case for CSS classes, descriptive camelCase for JavaScript functions and values, and keep module tests named `<module>.test.cjs`. No formatter or linter is configured, so match the surrounding file style.

## Testing Guidelines

Use Node's built-in `node:test` and `node:assert` APIs. Add or update a colocated `*.test.cjs` file for behavior changes, then run `node --test *.test.cjs`. Cover normal behavior, boundary values, and invalid input where relevant. Rebuild with `node build.cjs` when packaged UI output must reflect source changes.

## Commits & Pull Requests

Recent history uses short, imperative Conventional Commit subjects, such as `docs: add Finora README`. Follow `<type>: <summary>` (for example, `fix: handle empty holdings`). Pull requests should explain the user-visible change, list verification commands and results, link related issues when available, and include screenshots for visual changes.
