# Implementation scope and backlog

24 December 2026. This is the Mac-side foundation requested by the owner. The build overlaps M1 preparation while M0 hardware validation remains incomplete; it does not bypass M0 or certify M1/M2/M5.

## Completed for this development slice

| Requested step | Result |
|---|---|
| 1. Organize project | Root README/AGENTS, apps/packages/db/docs/infra/deploy/tests/scripts; original documentation preserved |
| 2. Version control | Independent local Git repository and foundation branch; local environment/hardware evidence ignored; no remote/push |
| 3. First workflow | Documented and implemented project → simulated VM request → operation → stop/start/restart/delete |
| 4. Contracts/schema/backlog | OpenAPI 3.1, strict shared input schemas, migration 001, state/DB design, sequenced work items |
| 5. Local build/test | Persistent PostgreSQL control plane, simulated runtime and local console; see verification evidence |

## Requirement coverage is partial

| SRS scope | Local evidence | Still required |
|---|---|---|
| CF-D05-R01/R02/R03; CF-X07/X08/X09 | API schema/ownership, reservations, duplicate/concurrent requests, retries and stale-worker tests | Real agent failures, privilege separation, production IAM, broader performance/operational review |
| CF-D07-R02; CF-X10 | Simulated lifecycle and retained-volume metadata | Real guest boot/access, storage contents, networking and deletion recovery |
| CF-D10-R01/R02 | Transactional initial migration, foreign keys, active-operation uniqueness | Upgrade/migration checksums, runtime DB role, production backup/restore |
| CF-D04-R02/R03; CF-D06-R01 | Console progress/errors/retention notice and OpenAPI; authenticated create/stop/delete browser walkthrough and desktop/mobile layout checks | Complete accessible product UX, independent quickstart and complete contract suite |
| CF-D16-R01; CF-X13 | Two local identities, ownership and revocation tests | Invitations, full sessions/RBAC, privileged recovery/MFA, guest-path revocation |
| CF-X11/X12/X14/X15 | Design/backlog only | Meter ledger, data policy, image/build boundary and actual recovery tests |

Do not change the v0.3 register's real-platform test statuses to Passed from these results. Local tests have their own evidence file and explicit simulator boundary.

## Work items

| ID / phase / lead | Deliverable and acceptance | Dependencies / status |
|---|---|---|
| CF-FND-01 / M1 / D12 | Source structure, reproducible local setup, ignored secrets | Implemented locally |
| CF-FND-02 / M1 / D05/D06 | OpenAPI, stable errors, schema validation and live response checks | Implemented for subset |
| CF-FND-03 / M1 / D10 | Initial metadata migration, atomic reservations | Implemented; least-privilege runtime role deferred |
| CF-FND-04 / M2 preparation / D05 | Durable worker, idempotency, generation fencing, bounded uncertainty | Implemented against simulator |
| CF-FND-05 / M1–M2 preparation / D04 | Console for first workflow with honest observed state | Implemented local console |
| CF-011 / M0-B / D07 | Actual guest boot and sustained-capacity evidence on approved host; choose supported flavour | M0 discovery, backup/owner setup decisions; pending |
| CF-012 / M0-B / D08/D16 | Household/management/tenant isolation matrix, IPv4/IPv6 negative tests | Network/router inventory and approved topology; pending |
| CF-013 / M1 / D16 | Invitation/session/RBAC design, least-privilege runtime DB user and privileged recovery | ADR review; pending |
| CF-014 / M1 / D10 | Migration checksum/drift/upgrade tests and compatibility policy | Initial schema; pending |
| CF-015 / M2 / D07/D05 | Authenticated restricted agent plus real hypervisor adapter; persisted fences after agent recovery | CF-011/012/013; pending |
| CF-016 / M2 / D08/D09 | Network/volume ownership, allocation, attachments and real retained-data tests | CF-015; pending |
| CF-017 / M2–M3 / D05/D09 | Explicit volume deletion and project cleanup preview with interruption recovery | CF-016; pending; routes unavailable |
| CF-018 / M2–M4 / D19 | Usage intervals/uncertainty/corrections; no reservation-as-billing shortcut | Real observed lifecycle events; pending |
| CF-019 / M1–M5 / D16/D20 | Account-data inventory, retention/export/deletion and backup expiry | Identity/data design; pending |
| CF-020 / M3 / D11/D17 | Approved images, source/redirect/extraction controls, isolated custom builds | Runtime isolation; pending |
| CF-021 / M3–M5 / D15/D10 | Consistent backup and isolated restore with no autostart until reconciliation | Backup target, real storage/metadata; pending |
| CF-022 / M1–M5 / D13/D14 | Health metrics, queue age, retries-exhausted alert, capacity/backup alerts and admin runbook | Local health baseline; pending |
| CF-023 / M3–M4 / D22 | Lab manifests, expiry and temporary-resource cleanup | Real workloads, quotas, usage; pending |
| CF-024 / M1–M5 / D17/D18 | CI provenance, security checks, broader contract/accessibility tests and release gates | Workflow provided, remote execution pending |

Functional leads are not staffing commitments. Assign named owners when work is accepted. Deferred work must include acceptance tests, affected SRS IDs, evidence and release impact before becoming Ready.
