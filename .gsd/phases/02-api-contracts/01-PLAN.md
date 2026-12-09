---
phase: 2
plan: 1
wave: 1
depends_on: []
files_modified:
  - client/src/modules/opd/OpdPage.jsx
  - client/src/modules/doctor/DoctorDeskPage.jsx
  - client/src/modules/ipd/IpdPage.jsx
  - client/src/modules/emr/EmrPage.jsx
  - client/src/modules/ot/OtPage.jsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - React patient queues and registration use active Node endpoints with accepted payloads.
    - React pages do not call endpoint paths absent from the mounted backend.
    - API errors are surfaced in React rather than silently presented as empty lists.
  artifacts:
    - Each touched page uses a route present in server.js or a registered route module.
    - Focused contract checks cover corrected URL and response fields.
---

# Plan 2.1: Restore Active React API Contracts

<objective>
Repair confirmed React-to-Node path mismatches before expanding workflow parity.

Purpose: Several React modules currently turn 404s into empty lists or cannot save because browser requests do not match backend routes.
Output: React pages that use active OPD, Doctor, IPD, EMR, and OT endpoint contracts.
</objective>

<context>
Load `.gsd/SPEC.md`, `.gsd/ROADMAP.md`, relevant React module pages, endpoint definitions in `server.js`, and `routes/doctor_routes.js` / `routes/ot_routes.js`.
</context>

<tasks>
1. Change OPD registration and Doctor queue URLs to actual registered handlers, preserving payload/response semantics. Add a focused contract test for these route paths.
2. Change IPD and EMR data requests to existing list/summary contracts; ensure loading and request errors are surfaced.
3. Use an active OT list/search API and verify the referenced handler is registered. Do not mount duplicate legacy handlers without checking authorization and route precedence.
</tasks>

<success_criteria>
Every touched page receives expected data from a registered Node handler, and focused checks plus frontend build pass.
</success_criteria>