# Cloud Frame local services

[AWS, Azure and Google Cloud comparison across all five areas](CLOUD_COMPARISON.md)

One npm workspace per process. The root package coordinates 30 workspaces. This is a single-Mac simulation. The Windows agent is excluded.

## Start and stop

Use Node 22.14 or later and run commands from the root. Install with npm ci in a fresh checkout. The compact npm run dev workflow remains available with its existing database. Stop other copies before binding the same sockets or port.

1. Run `npm run setup:local` on a fresh installation or `npm run db:start` for an existing installation.
2. Run `npm run services:init` once for the separate simulation profile. This creates fresh schemas and restricted users in the local development database, requiring PostgreSQL role and schema creation privileges. Existing compact projects stay in their original schema. Keep .local/split-profile private and never commit or copy the entire directory.
3. Run `npm start` to start the stack, or `npm start -w @cloud-frame/library` to run just Library. In another terminal use `npm run health -w @cloud-frame/library`. Each service can run without the gateway. Clients use the gateway on 127.0.0.1 with PORT defaulting to 4310. Port 4311 is reserved. Missing routes return 503 when their owner is offline.
4. Stop a foreground process or group with Ctrl-C. Other children survive a peer exiting. Start separately for independent restarts. The development commands npm run dev:services and workspace npm run dev retain the original shared database profile. Do not mix profiles on the same sockets.

## Workspace controls

| Action | Whole monorepo | Example workspace |
|---|---|---|
| Build | npm run build | npm run build -w @cloud-frame/audit |
| Package smoke checks | npm run test:services | npm test -w @cloud-frame/audit |
| Source start | npm start | npm start -w @cloud-frame/audit |
| Readiness | npm run health | npm run health -w @cloud-frame/audit |
| Counters | npm run metrics | npm run metrics -w @cloud-frame/audit |
| Build and select locally | npm run deploy:services | npm run deploy -w @cloud-frame/audit -- DIGEST |
| Run selection | npm run start:releases | npm run start:release -w @cloud-frame/audit |
| Restore selection | npm run rollback:services | npm run rollback -w @cloud-frame/audit |

Build prints the SHA-256 digest. Deploy and rollback change the selection for the next start. Stop the affected service, run the selection and check readiness. Roll back and restart if the check fails. Fleet rollback switches each available previous selection independently. It is not atomic across the group. Rollback covers application code only. Keep compatible schema versions. The release checker requires matching package-lock.json. No release is sent to a remote destination by these commands.

Each build under .local/releases/NAME/DIGEST includes its own package.json, Node bundle and supporting assets. Run a separate copy from a short path for standalone testing. No monorepo node_modules are needed. Keep writable runtime state separate from the verified original. For a database service provide only its own local .local/split-profile/NAME and ready marker. HTTP APIs use DEV_OPERATOR_TOKEN and DEV_OTHER_TOKEN from the local development environment. Preserve .local/vault.key across Secrets restarts. Supplychain requires the separately verified .local/debian-build-kit-v2. Live reports use the checkout when launched there and the included files when run in a copy.

## Authentication and monitoring

Local HTTP uses owner-only Unix sockets and independent random gateway credentials per target. The gateway discards external service headers. User bearer tokens remain mandatory for protected endpoints. The local operator uses separate credentials for /internal/live, /internal/ready, /internal/metrics and supported /internal/report calls. Use `npm run report -w @cloud-frame/qa`. Rotate local credentials by stopping affected processes and replacing their private token files before restart. This is a single-user development trust boundary. Processes sharing a macOS user can read each other's local files.

Readiness checks local dependencies. Gateway readiness indicates process health, not the entire fleet. Metrics include request totals, failed and denied requests, aggregate elapsed milliseconds and uptime. Counters reset on restart. No external telemetry is sent.

## Ownership

| Roadmap | Process | Current responsibility |
|---|---|---|
| D01 | product | Catalogue |
| D02 | architecture | Route map and decision record hashes |
| D03 | delivery | Backlog work items |
| D04 | frontend | Allowlisted console assets |
| D05 | backend, gateway, worker | Projects and health, routing, simulated queue |
| D06 | integrations | API and Postman specifications |
| D07 | compute | Instances and launch |
| D07 | library | Images, templates and snapshots |
| D08 | networking | Networks and shared infrastructure changes |
| D09 | storage | Volume listings |
| D10 | data | Managed data and backup operations |
| D11 | containers | Application operations and history |
| D12 | platform | Host inventory, previews, readiness and simulated lifecycle |
| D12 | devops | Migration and CI file hashes |
| D13 | sre | Operator status |
| D14 | observability | Operation history and audit event delivery |
| D14 | audit | Project audit history |
| D15 | recovery | Cleanup preview |
| D16 | identity | Accounts and profiles |
| D16 | secrets | Encrypted secret writes and audited reveal |
| D16 | memberships | Project roles and membership |
| D17 | supplychain | Pinned v2 guest kit integrity |
| D18 | qa | API method and path parity across specifications |
| D19 | finops | Usage and quota |
| D20 | documentation | Guide and design file hashes |
| D21 | design | Console stylesheet inventory and palette |
| D22 | academy | Labs, courses and learning |
| D22 | certificates | Read-only Academy certificate verification |

D02, D03, D06, DevOps, D17, D18, D20 and D21 are read-only report services. Supplychain requires the private v2 kit. QA compares methods and paths only. Continue running contract checks and integration tests separately.

## Data ownership and delivery

The registry assigns 20 scoped PostgreSQL logins, one per database-backed service including the simulated worker. Separate NOLOGIN roles own schemas. Read-only APIs use explicit grants. Data can list secret metadata for authorized owners. Only Secrets reads ciphertext. Recovery reads project and store IDs for counts.

The database trigger publishes an audit event ID and action in the same transaction as the audit write. Observability claims up to 100 rows using SKIP LOCKED every second. The inbox primary key deduplicates retries. Removal and receipt commit together. A failed batch stays queued. This is a local PostgreSQL outbox with one consumer. It does not implement a cross-database transaction coordinator.

Capacity, quota, membership checks, audit and idempotency still use PostgreSQL transactions and shared libraries. Some changes span schemas, including Compute allocating boot volumes and Academy awarding certificates. Shared database availability, cross-schema foreign keys and migrations remain coupling points. Each workspace can run alone with its required dependencies.

## API decomposition

See [the gateway and capability diagram](API_BOUNDARIES.md). The client contract remains the root OpenAPI.yaml. Test the complete isolated profile with tests/standalone.test.ts and tests/isolation.test.ts against a disposable local development database. The test fixtures remove only their generated schemas and roles.
