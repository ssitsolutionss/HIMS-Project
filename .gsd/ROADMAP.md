# Railway Deployment Fix Roadmap

## Phase 1: Production Build and Runtime

- Make build/start scripts deterministic and declare a supported Node runtime.
- Make Express React-first for production routes while preserving API dispatch.
- Initialize the selected SQLite database before listen and report configuration failures clearly.
- Add explicit Railway Nixpacks build/start/healthcheck configuration.

## Phase 2: Repository Hygiene and Verification

- Ignore dependency folders, build output, and environment files; untrack committed client build files without deleting local output.
- Run production build, backend syntax test, then start the server locally and verify health, SPA deep-link, and API responses.
- Document optional Railway environment variables and SQLite persistence requirements.