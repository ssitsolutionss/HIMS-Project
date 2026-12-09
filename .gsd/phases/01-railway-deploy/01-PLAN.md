---
phase: 1
plan: 1
wave: 1
depends_on: []
files_modified:
  - .gitignore
  - package.json
  - railway.json
  - server.js
  - client/vite.config.js
autonomous: true
user_setup: []

must_haves:
  truths:
    - The production server starts only after SQLite is initialized and binds Railway's assigned port on all interfaces.
    - React routes resolve to the built frontend while API requests continue to backend handlers.
    - Root build/start commands are explicit and repeatable on Railway.
    - Generated folders and environment files are ignored, and tracked build output is removed from the index without deleting local files.
  artifacts:
    - railway.json configures Nixpacks build, start, and health check.
    - server.js serves React assets and SPA fallback without swallowing API paths.
    - package.json contains the production scripts and Node engine requirement.
---

# Plan 1.1: Railway Single-Service Runtime

<objective>
Fix Railway build, startup, frontend serving, database readiness, and generated-file tracking.

Purpose: Railway currently has no explicit deploy manifest, the server defaults to port 8080, frontend static routing loses to legacy HTML, and startup does not wait for SQLite.
Output: A repeatable production build and a single Node service that serves React and APIs.
</objective>

<context>
Load `.gsd/SPEC.md`, `package.json`, `client/package.json`, `client/vite.config.js`, `.gitignore`, `server.js`, and `database/database.js`.
</context>

<tasks>
1. Update ignore rules, root scripts, Node engine, dev proxy target, and Railway config. Untrack `client/dist` using an index-only operation so the local build remains present. Verify config JSON, scripts, ignore behavior, and tracked-file state.
2. Make Express serve build assets, serve SPA fallback only for non-API browser requests, and preserve legacy asset mapping as fallback. Add `/api/health`. Defer listen until all routes are registered and DB initialization succeeds; bind `0.0.0.0` at `PORT || 3000` with clear startup errors. Verify syntax and route ordering.
3. Run root production build, start the server with a temporary local port, and smoke-test `/`, a React deep link, `/api/health`, and an existing API route. Stop the test server and report Railway environment and persistence requirements.
</tasks>

<success_criteria>
The root build passes; server startup waits for DB readiness and binds the configured interface/port; React documents and deep links are served; `/api/*` is never answered by the SPA fallback; and generated output is ignored and untracked.
</success_criteria>