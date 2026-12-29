# Cloud Frame local services

This Mac simulation supports two modes. Use one at a time. The existing npm run dev command keeps a compact API and embedded simulation worker. The split mode uses independent processes in one repository.

## Running locally

With the existing local simulation database and development environment prepared, run `npm run dev:services` to start all 23 services, the gateway and the simulated worker. The group stops together on Ctrl-C or child failure. The gateway binds to 127.0.0.1 on PORT (default 4310, 4311 reserved). Check individual services separately. /healthz checks the backend database connection only.

For independent lifecycles use `npm run service -- NAME` in separate terminals, including gateway and worker when needed. For example, start frontend, product and gateway for a console asset and catalogue smoke test. Other pages need their own dependencies. Stop individual processes with Ctrl-C. A missing service returns 503. The gateway never retries a mutation. Check operation history and reuse the original idempotency key for an identical retry after a connection failure.

The private HTTP sockets live in .local/services with owner-only directory permissions. Use a short checkout path for Unix socket limits. No report is published by the gateway. For example, with qa running, use the following local check.

    curl --unix-socket .local/services/qa.sock http://localhost/internal/report

## Ownership

| Roadmap | Process | Current responsibility |
|---|---|---|
| D01 | product | Catalogue |
| D02 | architecture | Route map and decision record hashes |
| D03 | delivery | Backlog work items |
| D04 | frontend | Allowlisted console assets |
| D05 | backend, gateway, worker | Projects and health, routing, simulated queue |
| D06 | integrations | API and Postman specifications |
| D07 | compute | Instances, library and launch |
| D08 | networking | Networks and shared infrastructure changes |
| D09 | storage | Volume listings |
| D10 | data | Managed data, backups and secrets |
| D11 | containers | Application operations and history |
| D12 | platform | Host inventory, previews, readiness and simulated lifecycle |
| D12 | devops | Migration and CI file hashes |
| D13 | sre | Operator status |
| D14 | observability | Operations and audit history |
| D15 | recovery | Cleanup preview |
| D16 | identity | Accounts, profiles and membership |
| D17 | supplychain | Pinned v2 guest kit integrity |
| D18 | qa | API method and path parity across specifications |
| D19 | finops | Usage and quota |
| D20 | documentation | Guide and design file hashes |
| D21 | design | Console stylesheet inventory and palette |
| D22 | academy | Labs, courses, learning and certificate verification |

D02, D03, D06, DevOps, D17, D18, D20 and D21 are read-only report services. Supplychain requires the private v2 kit. QA compares methods and paths only. Continue running contract checks and integration tests separately.

## Remaining boundaries

The processes share a release tree, libraries and local user trust. API domains still share credentials, PostgreSQL schema and business logic. Each standalone API pool allows two connections. The worker has its own pool. The split mode costs more memory than compact mode. Keep it on the Mac.

Separate persistence needs explicit data ownership and transaction design first. Network and volume changes currently use the shared infrastructure command. Preserve atomic quota and capacity reservations, audit writes, authorization before replay and worker fencing. Future work includes per-service database permissions, independently versioned builds, readiness checks and controlled deployment. The Windows host agent stays outside the launcher. No mode authorizes physical operations.
