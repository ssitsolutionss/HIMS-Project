# Railway Production Deployment Specification

Status: FINALIZED

## Goal

Deploy HIMS as one Railway service with a Node.js/Express backend serving the production React frontend.

## Requirements

- Root `npm run build` installs the client from its lockfile, builds `client/dist`, and validates the server syntax.
- Root `npm start` initializes SQLite before accepting requests and listens on `0.0.0.0` at `process.env.PORT || 3000`.
- Express serves React build assets and supports React Router deep links without intercepting `/api/*` requests.
- Database initialization failures produce a clear diagnostic and a nonzero process exit. `HIMS_DB_PATH` remains optional; the existing SQLite path fallback works without `DATABASE_URL`.
- Railway deployment settings explicitly run the root build and start commands and expose a health endpoint.
- Git ignores dependency folders, frontend/backend build outputs, and `.env` files. Tracked generated build output is untracked without deleting local copies; existing local database changes are preserved.
- Local production build and startup/HTTP smoke checks pass, and required Railway environment configuration is documented.

## Acceptance

`npm run build` succeeds; `npm start` binds to the assigned Railway port on all interfaces after DB initialization; `/`, a React deep link, and `/api/health` return the expected responses; API routes are not replaced by the SPA fallback; and generated local artifacts are not tracked.