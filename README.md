# Cloud Frame

A private cloud learning platform, developed on the Mac with a future workload host on the Dell. This repository contains the planning baseline and a working **local control-plane simulation**. It does not provision real virtual machines or satisfy the private-beta release gate.

## Run on the Mac

Prerequisites: Node.js 22.14+ and PostgreSQL 15+ binaries. This foundation was tested on the existing Mac with Node 25.6.1 and PostgreSQL 15. The setup scripts use a project-local database, not an existing system database. Nothing is installed on the Dell.

```sh
cd /Users/DELL/Desktop/SE/cloud_frame
npm ci
npm run setup:local
npm run check
npm run dev
```

Open **http://127.0.0.1:4310**. Open the ignored local `.env` file in your editor and copy `DEV_OPERATOR_TOKEN` into the console. This is a generated development token, not a real customer sign-in. It stays in the browser tab's memory. `.env` and `.local/` must never be committed or copied to the Dell.

Create a project, request a simulated instance, watch its operation, then stop/start/restart/delete it. Deletion retains the persistent-volume record and disk reservation. There is deliberately no volume-deletion endpoint yet. The UI labels all runtime work as simulation; no hypervisor or host commands are executed.

The API binds only to `127.0.0.1:4310`. The database binds only to `127.0.0.1:55439` with a generated password. If either port is occupied, inspect the existing service rather than stopping it. The local database helper discovers Homebrew PostgreSQL 15 or uses `POSTGRES_BIN=/path/to/postgres/bin`. It neither installs PostgreSQL nor starts it at system boot.

Stop the app with Ctrl+C, then stop this project's database with `npm run db:stop`. Restart with `npm run db:start`. Existing `.env` and database contents are preserved. For an existing PostgreSQL instance or CI, supply `DATABASE_URL`, `DEV_OPERATOR_TOKEN`, and `DEV_OTHER_TOKEN` explicitly and use `npm run db:migrate` instead of `setup:local`.

## What works

- Owned projects and development-token authentication, with a second identity for isolation tests.
- Versioned API, strict input validation, stable errors and correlation IDs.
- Atomic project/node reservations and durable queued operations in PostgreSQL.
- Same-key request replay, conflicting-input rejection and start-time quota checks.
- Worker leases, generation fencing, bounded retries and uncertain-allocation quarantine.
- Persistent simulated adapter state and volume retention after instance deletion.
- A local console, OpenAPI 3.1 contract and integration tests using an isolated temporary schema.

## Repository map

| Path | Purpose |
|---|---|
| `apps/api` | HTTP API and local development process |
| `apps/worker` | Durable operation worker, runnable in-process or separately |
| `apps/console` | Local development console, no frontend build required |
| `apps/node-agent` | Contract/handoff for future host agent; no host agent implementation |
| `packages/control-plane` | Transactional application logic and configuration |
| `packages/contracts` | Shared validation schemas and generated OpenAPI |
| `packages/adapters` | Persistent simulation adapter; future real runtime boundary |
| `db/migrations` | Versioned PostgreSQL schema |
| `scripts` | Local database/env setup, migrations and contract verification |
| `tests` | PostgreSQL integration and HTTP behaviour tests |
| `docs` | Design, ADRs, scoped backlog, evidence and Windows handoff |
| `infra`, `deploy` | Configuration ownership and deployment boundaries |
| `v0.3` | Preserved reviewed Word/PDF documentation pack |
| `M0_Discovery` | Inventory tooling and local discovery records |

[Documentation index](docs/README.md) · [First workflow](docs/design/FIRST_WORKFLOW.md) · [API](packages/contracts/openapi.json) · [Database design](docs/design/DATABASE.md) · [Backlog](docs/backlog/IMPLEMENTATION.md) · [Windows handoff](docs/WINDOWS_HANDOFF.md)

## Current limits

This is development evidence, not M1/M2/M5 acceptance. Production IAM/invitations, admin recovery/MFA, real VM/network/storage adapters, image acquisition, project deletion, volume deletion, metering, backups and restore, lab expiry, rate limits, telemetry/alerts and a production deployment pipeline remain backlog items. See the full capability matrix in `docs/backlog/IMPLEMENTATION.md`.

Synthetic capacity and quota fixtures are arbitrary test inputs, **not measured Dell limits**. The simulation doesn't prove tenant workload isolation, filesystem persistence, guest boot, hardware performance or recoverability. A queued operation that remains uncertain after five attempts stays reserved and requires investigation. No public exposure, payments or hardware changes are configured.

Source control is local. No remote repository, public deployment or cloud service has been created. Keep development and configuration source on the Mac; share reviewed source revisions or deployment artifacts with the Dell later, with separate machine-specific secrets.
