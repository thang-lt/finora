# Repository Guidelines

## Internal project context

If docs-internal/README.md exists, read it first and open only the spec relevant to your task. This directory is local to the checkout and ignored by Git. Check behavior against the source and update the affected local spec when its contract changes.

## Project Structure & Modules

Finora is a dependency-free browser app. The root-level `index.html` and `Finora.html` provide the UI; `app.js`, `views.js`, `overview.js`, `holdings.js`, `editor.js`, `charts.js`, `model.js`, `storage.js`, `shared.js`, and `numeric-input.js` contain app behavior. CSS is split across `style.css`, `responsive.css`, `design.css`, `holdings.css`, and `editor.css`. `build.cjs` packages the source into the distributable HTML. Tests live beside their modules as `*.test.cjs` or `*.test.mjs`.

## Build, Test & Development

- `node build.cjs` rebuilds the packaged HTML after source edits.
- `npm test` runs the full Node.js test suite.
- `node server.cjs` serves the app locally at `http://127.0.0.1:4173/`; pass a port as the third process argument to override it.

Run commands from the repository root. Use Node.js 24.2 or later. Run npm ci for server and test dependencies, npm start for the optional sync server, and npm test for the full suite, including server tests.

## Coding Style & Naming

Use two spaces for JavaScript and CSS indentation. Keep browser modules in plain JavaScript and follow each server, build, and test module's existing CommonJS or ESM convention. Use lowercase kebab-case for CSS classes, descriptive camelCase for JavaScript functions and values, and keep module tests beside their sources. No formatter or linter is configured, so match the surrounding file style.

## Testing Guidelines

Use Node's built-in `node:test` and `node:assert` APIs. Add or update a colocated test for behavior changes, then run `npm test`. Cover normal behavior, boundary values, and invalid input where relevant. Rebuild with `node build.cjs` when packaged UI output must reflect source changes.

## Commits & Pull Requests

Recent history uses short, imperative Conventional Commit subjects, such as `docs: add Finora README`. Follow `<type>: <summary>` (for example, `fix: handle empty holdings`). Pull requests should explain the user-visible change, list verification commands and results, link related issues when available, and include screenshots for visual changes.
