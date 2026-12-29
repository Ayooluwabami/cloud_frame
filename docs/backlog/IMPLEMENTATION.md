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
| CF-D16-R01; CF-X13 | Managed local keys, owner/editor/viewer roles and revocation tests | Invitations, full sessions/RBAC, privileged recovery/MFA, guest-path revocation |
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
| CF-013 / M1 / D16 | Invitation/session/RBAC design, least-privilege runtime DB user and privileged recovery | Local key authentication and project roles implemented. Invitations, sessions, runtime DB role and recovery pending |
| CF-014 / M1 / D10 | Migration checksum/drift/upgrade tests and compatibility policy | Local file and history checks, legacy upgrade and concurrency tested. Live schema comparison and multi-version testing pending |
| CF-015 / M2 / D07/D05 | Authenticated restricted agent plus real hypervisor adapter; persisted fences after agent recovery | CF-011/012/013; pending |
| CF-016 / M2 / D08/D09 | Network/volume ownership, allocation, attachments and real retained-data tests | CF-015; pending |
| CF-017 / M2–M3 / D05/D09 | Explicit volume deletion and project cleanup preview with interruption recovery | CF-016. Owner-only stop and retention preview implemented in simulation. Deletion and interruption recovery pending |
| CF-018 / M2–M4 / D19 | Usage intervals/uncertainty/corrections; no reservation-as-billing shortcut | Real observed lifecycle events; pending |
| CF-019 / M1–M5 / D16/D20 | Account-data inventory, retention/export/deletion and backup expiry | Identity/data design; pending |
| CF-020 / M3 / D11/D17 | Approved images, source/redirect/extraction controls, isolated custom builds | Runtime isolation; pending |
| CF-021 / M3–M5 / D15/D10 | Consistent backup and isolated restore with no autostart until reconciliation | Backup target, real storage/metadata; pending |
| CF-022 / M1–M5 / D13/D14 | Health metrics, queue age, retries-exhausted alert, capacity/backup alerts and admin runbook | Local CLI and dashboard include worker, queue, capacity and overdue backup alerts. Operator queue diagnostics and recovery guidance implemented. External notifications pending |
| CF-023 / M3–M4 / D22 | Lab manifests, expiry and temporary-resource cleanup | Guided sandbox simulation with expiry and per-account progress implemented. Real workload isolation and cleanup validation pending |
| CF-024 / M1–M5 / D17/D18 | CI provenance, security checks, broader contract/accessibility tests and release gates | Workflow provided, remote execution pending |

Functional leads are not staffing commitments. Assign named owners when work is accepted. Deferred work must include acceptance tests, affected SRS IDs, evidence and release impact before becoming Ready.

## Worldwide product discovery · 28 December 2026

Proposed work for the [three-market model](../product/BUSINESS_MODEL.md). Preserve M0 and the M5 and M8 gates. These are open tasks.

| Item | Milestone and lead | Evidence required |
|---|---|---|
| MARKET-01 | M0–M4 Product | Separate UK, Nigeria and US pilot records, current workaround and buyer approval path. Compare completion and return rates with the business model thresholds. |
| MARKET-02 | M4 Academy | Run the same synthetic exercise on shared desktop and phone. Measure first-load bytes against 20 MB, interrupt a submission, resume once and verify progress, expiry and one operation. |
| MARKET-03 | M4–M5 Education | Compare instructor review minutes and completed independent projects with existing teaching. Label simulation on submitted evidence. |
| MARKET-04 | M8 Billing | Quote in GBP, NGN and USD independently. Test provider eligibility, fee thresholds, pending transfer, duplicate confirmation, refund and invoice reconciliation in test mode. |
| MARKET-05 | M8 Product and operations | Verify local fixed and variable costs, break-even, peak capacity and cash downside independently before approving each offer. |
| MARKET-06 | Before participant data or external access, repeat at M8 | Document data flows and permissions. Obtain country-specific classification, tax and regulatory review per offer. Recheck Nigerian guideline commencement and provider certification before cloud entry. |
