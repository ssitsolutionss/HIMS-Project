# React + Node Migration Roadmap

## Phase 1: API Contracts and Shared React Infrastructure

- Reconcile current React API paths/payloads against active backend handlers and register only missing, intended routers.
- Establish reusable React module shell, patient search, table/filter, modal, toast, and print primitives where patterns repeat.
- Add contract/smoke coverage for all React entry data and mutation calls.

## Phase 2: Billing and Patient Lifecycle

- Complete Procedure/Investigation billing and Final Bill parity, including receipts, duplicate/update/refund/advice, discounts, payments, search/reports, and print/reprint.
- Complete OPD and IPD registration, edit, search, admission/transfer/discharge, reports, and simulation/bulk workflows.

## Phase 3: Clinical and Operational Modules

- Complete Doctor/Prescription/Discharge Summary, Nursing, Pharmacy, OT, RIS, and LIS workflows.
- Add missing APIs, validation, permissions, service/data integration, print rules, and focused regression tests.

## Phase 4: Admin, Communications, and Legacy Retirement

- Complete Dashboard/Login, Admin, Mail, and Helpdesk parity.
- Retire legacy HTML page routing/scripts only after feature parity and verification; retain shared static assets only when still needed.

## Phase 5: Full Verification

- Run backend suites, frontend production build, Railway production build/start/health checks, and module-level workflow tests.
- Record environment-dependent manual checks and migration leftovers.