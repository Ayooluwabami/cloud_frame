# Cloud Frame

[Solution architecture, service boundaries and database sharding](docs/design/SOLUTION_ARCHITECTURE.md) · [Monorepo controls](docs/design/SERVICES.md)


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

## Check the local simulator

Run `npm run db:migrate` before starting this version. With `npm run dev` running, use `npm run status` in a second terminal. Exit 0 means no alerts, 1 means attention needed and 2 means the database report failed. This on-demand report covers all local projects.

- A missing poll or a gap of 10 seconds means no worker recently checked the queue. Check the dev process and database connection. A recent poll from one worker does not guarantee every job is progressing.
- A queued request waiting 30 seconds warrants checking worker errors and backlog. Both time thresholds are provisional for development.
- Exhausted operations are a subset of running or reconciling work. Inspect operation history and simulated state before intervention. Preserve reservations while the outcome is uncertain.
- Available capacity subtracts reservations including retained disks. Check node enablement and whether another sim-tiny fits. Project quotas apply separately. These figures describe the simulator only.

## Local accounts and project access

Sign in with DEV_OPERATOR_TOKEN from .env. Open **Manage local accounts**, enter a lowercase username and create the account. Save the generated key immediately. Cloud Frame stores only its digest. If delivery fails, replace the key. Signing out clears the tab, while replacing or disabling the key invalidates it on the server. Reactivation issues a new key and restores existing memberships. Keys do not expire automatically.

Select an owned project and use **Project members** to assign an existing managed username. Sign in with the new key in another tab. Use **Refresh projects** after membership changes.

| Project role | Permissions |
|---|---|
| Viewer | Read resources, reservations, operations and audit events |
| Editor | Viewer access plus manage simulated instances, networks and disks |
| Owner | Editor access plus manage members |

Every active account can create a project and becomes its owner. Only the development operator manages accounts, sees node status and edits quotas on projects it owns. Removing access does not cancel accepted operations. Keep this simulator on loopback. Invitations, expiring sessions, MFA and account recovery are pending.

## Connect a simulated instance

Stop the instance and wait for the stopped state. In **Virtual networks**, create a named network, choose the instance and click **Connect**. In **Persistent volumes**, create a disk in MiB and choose **Attach**. Start the instance again. Stop it before changing attachments. Deleting the instance leaves all disks charged against quota until individually deleted. See [API behaviour](docs/design/API.md) for lease and storage rules.

## Launch library

Select a project and open **Launch library**. Owners and editors can save a template with a catalogue image and an optional data disk. To copy an instance, stop it first. A machine image saves its OS choice. A snapshot also saves attached data disk names and sizes. A clone immediately requests an independent instance with that same layout. Launching a saved item always creates a new instance without changing the source.

All launches use sim-tiny, a fresh system disk and no network connection. Saved items consume no simulated disk quota until launched. This simulator stores configuration only. It cannot preserve guest files, installed packages, memory or credentials. These snapshots cannot recover data.

## Applications and containers

Select a project and open **Deploy an application**. Enter a name, pick a simulated web or worker image and optionally add uppercase variables such as `REGION=local`, one per line. Use non-sensitive sample values only. The local database stores each revision's configuration in plain text.

Choose **Deployments & logs** to review simulated events and roll back. Redeploy replaces the entire environment. Rollback creates a new revision with the previous revision's settings. Each running app uses one simulated container with 1 vCPU and 256 MiB. Stop releases compute. Delete removes a stopped app, its revisions and its logs. Project audit events remain.

No registry images are fetched, no processes run and no network ports are published. The displayed messages are generated by the simulator.

## Data services on the Mac

Choose **Databases & object storage** in an active project. A database holds text records by key. A bucket holds files up to 4 KiB each. These are local PostgreSQL records with no separate database engine, SQL endpoint or S3 endpoint. All members can read them. Owners and editors can change them. Each store holds up to 64 entries and reserves 8 MiB including backup space. Running databases additionally use 1 vCPU and 256 MiB.

Choose **Back up now** or save an hourly or daily schedule. Leave the local worker running for automatic copies. Choose **Restore copy** and give the restored store a new name. Start a restored database to read its records. Check the contents before removing any original. Deleting a store also deletes all its recovery points. These copies share the same PostgreSQL database and cannot protect against Mac disk failure.

**Project secrets** is available only to the project owner. Use sample values. Create, rotate, reveal or delete a value. Reveal clears after 15 seconds, on tab hiding or on sign-out. The ignored file `.local/vault.key` is required to read stored secrets. Keep it private and preserve it separately from database copies. Secrets are excluded from store backups. Application environment fields still store plain text and do not resolve secret references.

## Dashboard navigation

After signing in, select the project in the top bar. **Overview** shows current reservations against quota and up to 20 changes in recorded order. Choose CPU, memory or storage and focus a chart point to inspect the timestamp and amounts. Spacing represents changes, not elapsed time. Click a resource count to open its service. **Activity** opens the project audit log and includes an operation history tab.

Use the sidebar or mobile menu to navigate. Routes such as `/#/instances` and `/#/data` remember the service only. Project and account selection remain local to the current session. Role-restricted services are hidden, and the API enforces authorization.

[Desktop preview](docs/evidence/dashboard-desktop.png) · [Mobile preview](docs/evidence/dashboard-mobile.png). Both use an isolated simulation fixture.

## Backup monitoring

Open **Backups** for the active project. The overview highlights stores with no retained copy and schedules overdue by at least 60 seconds. Open a store to inspect its recovery points, take a manual copy or change the schedule. A manual copy does not reset a missed scheduled run. The latest automatic timestamp covers retained copies only.

For an overdue alert, check **Monitoring** or `npm run status` for recent worker activity. Start the local simulator if needed. The worker processes one due store every five seconds and coalesces missed intervals. Check that the automatic timestamp advances, then restore to a new store and verify a record. An on-time copy alone does not prove recovery. All recovery points are local to the same PostgreSQL database.

## Cloud Frame Academy

Open [Academy](http://127.0.0.1:4310/#/academy) after signing in. No project is required. Start a lab, read its task, operate the practice controls and select **Check my work**. An incomplete check gives feedback. Passing saves a completion date and closes the sandbox. Repeat a completed lab to practice again.

| Course | Labs |
|---|---|
| Cloud foundations | Release compute while preserving a disk, connect a private subnet |
| Application delivery | Deploy a web service with environment settings, roll back a failed release |
| Data recovery | Schedule and capture a backup, restore and verify a separate copy |
| Access management | Grant read-only access, rotate an account key |
| Cloud storage | Move a persistent disk, publish a new object version |
| Service reliability | Clear a stalled queue, resolve a capacity alert |

Each learner gets one private 30-minute sandbox at a time. Active exercises resume across sign-ins. Reset restarts the exercise without extending the deadline. End discards the attempt. Progress is account-wide and survives cleanup. These guided simulations use isolated training records. They do not run guest workloads, manipulate project resources or consume project quota.

[Preview the course catalogue](docs/evidence/academy.png)

## Learning paths and certificates

Academy offers five paths including Identity and access, Storage and resilience, and Site reliability. Application delivery pairs Cloud foundations with Application delivery. Cloud operations pairs Cloud foundations with Data recovery. Switching paths preserves all completed work. Continue takes you to the first course without a certificate.

Each course includes a three-question practice quiz and a four-question final. Pass the quiz with at least two correct answers and complete both labs to unlock the final. Three correct final answers earn the course certificate. Attempts can be repeated and the best score is retained. Existing lab completions count.

The achievements section shows 13 badges for first lab, a perfect quiz, six courses and five paths. Download a course certificate as a scalable SVG with the account label, course, issue date and unique ID. These are local learning records without external accreditation or public verification.

[Preview the expanded Academy with sample progress](docs/evidence/learning-paths.png)

## Certificate verification

Sign in and open Academy. Use Verify on an earned certificate or paste the full ID into Verify a certificate. Compare the returned name, course and UTC issue date with the document. Any signed-in user with that ID can look up these fields. This checks the local issue record only. It cannot authenticate a modified SVG.

## API testing

Run `npm run dev` and import one of these files into your client.

- [OpenAPI.yaml](OpenAPI.yaml) contains the complete OpenAPI 3.1 contract.
- [Postman.yaml](Postman.yaml) is an OpenAPI 3.1 import with service tags and named request examples. Generate a collection from the definition in Postman or import it as OpenAPI in Insomnia.
- [Cloud_Frame.postman_collection.json](Cloud_Frame.postman_collection.json) is a native Postman v2.1 collection with separate action requests.

Start with GET /healthz on http://127.0.0.1:4310. Set bearer authentication to your local account key for GET /v1/me and GET /v1/academy. In the native collection set the private local value of token without the Bearer prefix. Keep credentials out of exports. Populate path variables and replace sample body IDs with real IDs from responses. For lab commands fetch the current session ID from GET /v1/academy after beginning a lab.

Send individual requests against disposable test resources. The collection includes deletion and key rotation. Use a new Idempotency-Key for each change. The native collection generates one per send, so set a fixed key before testing retries. Reuse that key only for the identical request.

Run `npm run contract:generate` after contract changes. `npm run check` checks for stale exports and validates request examples.

## Physical host monitoring

Open [Monitoring](http://127.0.0.1:4310/#/monitoring) as the operator. Physical hosts are observation-only and separate from worker capacity. See the [registry API](docs/design/API.md#physical-host-registry) and [Windows preview guide](apps/host-agent/README.md).

## Offline pairing rehearsal

Use the [SSH, certificate and two-device clock checklist](apps/host-agent/preflight/README.md). Run `npm run pairing -- check HOST_UUID` to review local evidence. This report cannot authorize a connection or enable physical scheduling.

## Reviewing infrastructure and project impact

- In **Monitoring**, select **Review readiness** beside a physical host. Inspect the offline Windows Time history, pairing checks and lifecycle events. Download JSON to keep a sanitized snapshot. Expired evidence needs a fresh check. No access or pairing changes occur.
- In **Usage & quotas**, project owners can choose **Preview cleanup** to compare current reservations with a hypothetical compute stop. Review unsettled operations in Activity. Disks, stored data and other project configuration remain in the estimate. No resource is stopped or deleted.

## Market direction

Worldwide, starting with the UK, Nigeria and the US. See the [business model](docs/product/BUSINESS_MODEL.md) and [Nigerian market study](docs/product/NIGERIA.md). The commercial proposals do not change simulation mode.
