# HIMS React + Node Migration Specification

Status: FINALIZED

## Goal

Complete the migration from legacy HTML/vanilla JavaScript screens to a React frontend backed by Node.js/Express APIs and the existing SQLite data store. Preserve the hospital workflows already implemented in the legacy app.

## Requirements

- All user-facing workflows currently exposed by `public/*.html` are reachable through React routes/components; no live workflow relies on legacy HTML or vanilla-JS DOM mutation.
- React uses active Node APIs for persisted reads/writes; route paths, payloads, validation, authorization, errors, and returned shapes agree.
- Preserve existing workflows and business rules for Billing/Final Bill, OPD/IPD, Doctor, Nursing, Pharmacy, OT, RIS/LIS, EMR/MRD, Admin, Dashboard/Login, Mail, and Helpdesk.
- Preserve search, filters, keyboard flows, modal/window behavior, read-only fields, discount/tax/payment calculations, patient lifecycle and authorization, and safe printing/reprinting.
- Keep the working single-service deployment: root build/start scripts, `PORT` binding on `0.0.0.0`, React static/SPA fallback, and `/api` passthrough.
- Ignore dependency folders, build outputs, environment files, and temp files; do not delete user data or local build files when untracking generated output.
- Add or update focused regressions and run build, backend checks, API tests, and UI smoke checks for changed slices.

## Acceptance

Every listed legacy screen/workflow has a feature-equivalent React implementation and real Node API support, existing workflow regressions pass, no remaining user-facing module is served from legacy HTML, and the production build/start/API smoke checks pass. Any environment-bound manual verification is called out explicitly.