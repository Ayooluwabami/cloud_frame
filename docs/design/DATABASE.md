# Database schema and migration plan

Migration: `db/migrations/001_foundation.sql`. PostgreSQL 15+. Migration 001 runs transactionally with a version marker and is safe to invoke again without replacing existing data. IDs are generated in the application. Timestamps are timezone-aware database values; API serialization is ISO UTC.

| Table | Ownership / purpose |
|---|---|
| actors | Local development identities; active flag supports revocation checks |
| projects | Owner, name and synthetic quota limits |
| nodes | Single simulated-node capacity and admission flag |
| resources | Tenant/project, deterministic ID, node, image/flavour, desired/observed state, generation |
| volumes | Project-owned persistent allocation; detached/retained on instance deletion |
| reservations | Nonnegative CPU/RAM/disk per resource; retained storage remains counted |
| operations | Durable intent, action, lease owner/deadline, attempts, generation, state/error |
| idempotency_keys | Actor/route/key uniqueness, canonical payload hash and original response |
| audit_events | Actor, project, action, target, correlation and timestamp; no secret values |
| simulated_vms | Simulator-owned generation/state tombstones; not real hypervisor inventory |
| schema_migrations | Applied schema versions |

Composite foreign keys prevent resources/volumes/operations being linked under a different project. A partial unique index allows only one active operation per resource. Capacity is checked inside the same serialized transaction that inserts reservations; nonnegative checks and ownership foreign keys protect structural consistency. CPU and RAM reservations are released only on observed stop/delete, while retained disks remain.

```mermaid
erDiagram
    actors ||--o{ projects : owns
    projects ||--o{ resources : contains
    nodes ||--o{ resources : hosts_simulation
    resources ||--|| reservations : reserves
    resources ||--o{ operations : records
    projects ||--o{ volumes : retains
    resources ||--o| simulated_vms : models
```

The runtime DB user is the local bootstrap owner, not a production least-privilege role. Audit rows are not tamper-proof and backups are not configured. Test execution creates a uniquely named `cf_test_*` schema, applies migration and fixtures, and drops only that schema afterward. It never truncates the development schema.

Migration policy: append future forward migrations; do not edit an applied schema silently. Before production migration tooling is accepted, add checksum/drift checks, migration/runtime role separation, upgrade fixtures, backup/restore evidence and a compatibility matrix. Application rollback must not automatically run destructive down-migrations. An unknown allocation after recovery remains reserved until reconciled.
