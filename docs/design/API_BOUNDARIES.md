# API boundaries and failure isolation

The client keeps the same URLs. The gateway selects a capability by path and forwards the original authorization and idempotency headers. Each service validates the caller again. The five new owners have dedicated packages, sockets, database access and release selections.

```mermaid
flowchart LR
 console[Console or API client] --> gw[Loopback gateway]
 gw -->|instances and launch| compute[Compute]
 gw -->|library| library[Machine library]
 gw -->|accounts and me| identity[Identity]
 gw -->|members| memberships[Memberships]
 gw -->|data| data[Data]
 gw -->|secrets| secrets[Secrets]
 gw -->|operations| obs[Observability]
 gw -->|audit| audit[Audit]
 gw -->|academy and learning| academy[Academy]
 gw -->|academy certificates| certificates[Certificate verification]
 compute --> pg[(Local PostgreSQL)]
 library --> pg
 memberships --> pg
 identity --> pg
 data --> pg
 secrets --> pg
 audit --> pg
 academy --> pg
 certificates --> pg
 pg -->|committed audit events| queue[Outbox]
 queue --> obs
 obs -->|deduplicated receipts| pg
```

## Requirements and checks

| Capability | Existing route under /v1 | Behaviour |
|---|---|---|
| Machine library | projects/{id}/library | Read and save templates, images and snapshots. Launch remains with Compute. |
| Memberships | projects/{id}/members | Authorize project roles before replay. |
| Secrets | projects/{id}/secrets and child IDs | Require ownership, encrypt writes and audit reveals. |
| Audit | projects/{id}/audit | Project-scoped reads. An unavailable reader does not stop audit insertion. |
| Certificates | academy/certificates/{id} | Verify Academy records only. No host certificate operations. |

The gateway returns 503 when a destination is down and never automatically retries mutations. Retry an identical change with the same idempotency key after checking operation history. Synchronous consistency protects permissions and quota. Delayed event receipts do not change the authoritative audit trail.

Before introducing replicas or sharding, measure request latency, database contention, queue age and memory per service. Keep authorization, quotas, secrets and resource placement off stale caches. Cache public catalogue data only after measuring demand and defining invalidation. The current environment has one database and one gateway. No high-availability target has been demonstrated.
