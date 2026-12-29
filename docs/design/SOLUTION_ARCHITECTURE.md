# Cloud Frame | Solution architecture

[AWS, Azure and Google Cloud comparison across all five areas](CLOUD_COMPARISON.md)

Working design supplement to [SRS v0.3](../../v0.3/Cloud_Frame_SRS_v0.3.docx), [Architecture v0.3](../../v0.3/Cloud_Frame_Architecture_v0.3.docx) and the [104-row register](../../v0.3/Cloud_Frame_Requirements_Traceability_v0.3.csv). The register remains the acceptance baseline. Local tests cover parts of these requirements. No release gate changes here.

## 1. Functional requirements

The initial user journey is a learner or developer signing in, selecting a project, starting a lab or requesting simulated infrastructure, following progress and checking what persists. The operator must be able to stop admission and isolate failures without losing the resource ledger.

| ID and baseline | Required outcome | Acceptance scenario |
|---|---|---|
| F1 · CF-D05-R01, CF-X01, CF-X09 | Identity resolves actors. Memberships authorizes each project action. | Revoke an editor, replay the same request and verify the previous response is withheld. |
| F2 · CF-D01-R01, CF-X14 | Product lists available offerings. Library records supported machine recipes. | A stored template can be inspected while Compute is down. Unsupported recipes cannot launch. |
| F3 · CF-D05-R02, CF-X07–X08 | Compute reserves project and node budgets and records intent together. Worker converges simulated state. | Race two requests for the last slot. Exactly one can commit. A stale completion cannot change state. |
| F4 · CF-X02, CF-X10 | Networking maintains unique addresses. Storage preserves persistent volumes. | A delete frees its leased IP only after confirmation. A retained disk still consumes quota. |
| F5 · CF-D10-R04, CF-D16-R03 | Separate managed data, application and secret access. | Listing data returns authorized metadata. Ciphertext cannot be read by the Data login. Secret reveal requires ownership and an audit entry. |
| F6 · CF-D22-R01–R04 | Academy isolates temporary learning sessions from persistent resources. | An expired lab cannot be reused. Certificate lookup stays available when the learning process stops. |
| F7 · CF-D05-R04, CF-D14-R01, CF-X11 | Operations, audit receipts and usage remain attributable. | Stop delivery, commit two events, resume and verify both receipts once. No simulated charge creates an invoice. |
| F8 · CF-X04, CF-D13-R02 | Operators can build, probe, roll back and diagnose one capability. | Stop Library. Its route returns 503 while catalogue remains accessible. Revert a bad build and verify readiness and a representative read. |

## 2. Non-functional requirements

| ID | Requirement | Verification and status |
|---|---|---|
| N1 · Correctness | No double allocation, cross-project disclosure, stale worker mutation or lost acknowledged operation. | Zero tolerated in concurrency, replay and outage drills. Block release on any violation. |
| N2 · Availability | Isolate process failure. Preserve authorized read paths when a separate API fails. Fail closed where identity or capacity is uncertain. | Record eligible successful requests divided by eligible requests per capability. Include timeouts, 5xx and capacity-induced throttles. Report missing observations separately. |
| N3 · Latency | Bound interactive reads independently from asynchronous operation completion. | Proposed lab budgets below. Record p50, p95, p99 and error rate by route template and region. |
| N4 · Scale | Scale a busy API without multiplying all other workloads or exceeding database connection limits. | Measure load, pool wait, queue age and memory per process. Validate one changed replica count under synthetic load before rollout. |
| N5 · Recovery | Preserve volumes, authorized audit and ledger history across restart. | Demonstrate restore on a clean target and reconcile allocations. Backup, measured RPO and RTO remain open under CF-X15 and CF-D15-R04. |
| N6 · Privacy and operations | Minimize identifiers, bound retention and separate tenant and operator visibility. | Review access, exports, erasure, redaction, retention and incident evidence under CF-X12 and CF-X13. |
| N7 · Portability | Each package starts outside the source tree with its declared fixtures. | Boot every release independently, check health and exercise its assigned route or report. Verify bad credentials and altered releases fail. |

No approved SLA exists. As an illustration, 99.9% time availability permits 43 minutes 12 seconds of downtime in 30 days. A request-based objective has a different denominator. Decide objectives from pilot data and staffed response capacity. The example diagram's traffic and uptime numbers are not Cloud Frame forecasts.

## 3. High-level design

### 3.1 Deployed shape in the Mac simulation

[Editable Excalidraw diagram](Cloud_Frame_Services.excalidraw)

There are 30 runnable packages across 22 accountable functions. Nineteen serve API domains, one serves the console, eight provide private reports, one routes requests and one processes simulated jobs. See [all owners and operating commands](SERVICES.md), [gateway detail](API_BOUNDARIES.md) and [the public contract](../../OpenAPI.yaml).

```mermaid
flowchart LR
 U[Console or API client] --> G[Gateway on loopback]
 G --> F[Frontend]
 G --> IAM[Identity · Memberships · Projects]
 G --> C[Catalogue · Library · Compute]
 G --> N[Networking · Storage · Containers]
 G --> D[Managed data · Secrets]
 G --> E[Academy · Certificate verification]
 G --> O[Platform · SRE · Recovery]
 G --> A[Operations · Audit · FinOps]
 IAM & C & N & D & E & O & A --> P[(PostgreSQL with scoped schemas)]
 P --> J[Operation queue]
 J --> W[Simulation worker]
 W --> P
 P --> X[Transactional audit outbox]
 X --> R[Observability inbox]
 M[Local operator] --> H[Private readiness and metrics sockets]
 M --> T[Eight private reports]
```

Boxes group services for readability. The frontend talks to a stable API. There is no generic departmental API server in split mode. Authentication of the gateway and authorization of the end user are separate. Report sockets stay private. The compact development server remains a fallback.

### 3.2 Design by workload

| Department | Independent APIs today | Scale signal and next boundary |
|---|---|---|
| D05 Backend | Projects and Gateway | Separate request routing saturation from project creation lock wait. Consider a search projection only when indexed listing misses its budget. |
| D07 Compute | Library and Compute | Read-heavy recipe lookup scales separately from instance mutations. Split scheduler and reconciliation queues if lease contention rises. |
| D08 and D09 | Networking and volume reads | Network and volume mutations still share infrastructure commands. Extract volume commands only after attachment fencing and quota tests exist. |
| D10 and D16 | Data, Secrets, Identity and Memberships | Measure authentication failures, secret access and backup queue age separately. Isolate an overloaded backup executor before increasing API concurrency. |
| D13 and D14 | SRE status, Operations and Audit | Track API failures, oldest pending job, oldest undelivered event and audit read latency. Separate live operations from export workloads. |
| D19 | Usage and quota | Keep authoritative admissions synchronous. Extract historical aggregation when scans interfere with admission. |
| D22 | Academy and Certificates | Separate certificate lookup from interactive learning. Isolate grading when submissions delay lab access. |

The reference's search, detail and write pattern maps to catalogue or library discovery, resource detail and mutation requests. Search, caching and queueing are justified by a measured workload. A separate database for every HTTP verb would fragment invariants.

### 3.3 Critical write path

1. The gateway selects the service and supplies a private credential. The service validates the user, body and current project role before replay.
2. For a simulated launch, lock the admission boundary, check placement, project quota and host capacity. Persist the operation, reservations, resource intent, idempotency result and audit together. Failure rolls back the group.
3. Return the operation ID. The worker leases the job, increments its generation, executes only the simulated adapter and rejects stale updates. Uncertain outcomes retain capacity.
4. The client polls Operations. Audit history is readable independently of receipt delivery. A delayed receipt must never authorize an action.

## 4. Deep dive | High availability and fault tolerance

The Mac has a single gateway, single PostgreSQL instance, common host, local filesystem and one worker. A second process on this laptop does not protect against host loss. The first resilience milestone is recoverability.

| Failure | Immediate behaviour | Recovery test and owner |
|---|---|---|
| One API exits | Other processes continue. Its gateway path fails with 503. | D12 restart the affected release, probe readiness, execute a read and confirm no sibling restart. |
| Gateway disappears after commit | The client cannot infer failure. | D05 recover the operation with the same scoped key and body. Check exactly one reservation. |
| Worker dies while holding a lease | Capacity remains reserved. | D07 expire the lease, reconcile state and fence the previous generation. Alert on exhausted retries. |
| Outbox consumer stops | Committed audit rows remain durable. | D14 measure backlog and age, resume bounded batches and compare event IDs. |
| Identity, quota or primary database unavailable | Deny dependent writes. Never fall back to a stale authorization or another shard. | D10 restore one authoritative writer, reconcile pending work and validate access before reopening admission. |
| Host, disk or region lost | Current simulation unavailable. | D15 independent backup, restore rehearsal, data verification and measured recovery are prerequisites to any availability promise. |

**Proposed multi-host evolution.** One regional cell contains redundant gateways, independently replicated stateless APIs, leased workers and a database primary with a standby in another failure domain. A cell owns a defined set of projects and host capacity. Use a quorum-backed failover controller with fencing before promoting a writer. Remove unready replicas from rotation. Ensure remaining replicas can carry peak load after the largest single failure. Start with one writable region per project. Avoid cross-region active-active capacity writes.

Retry only safe reads within an overall deadline, at one layer, with bounded backoff and jitter. Never replay secret reveal automatically, even though it uses GET. No automatic mutation retry at the gateway. Limit concurrent requests by tenant and operation type. Shed optional reports and analytical queries before starving authorization and status checks. Exercise loss of one API, worker and database independently before promising resilience.

## 5. Deep dive | Low latency and scaling

Start with a reproducible experiment. Use synthetic data, report the machine, commit, data cardinality, network profile, concurrency and cache state. Measure warm and cold behaviour separately. Compare UK, Nigerian and US client conditions before selecting deployment regions.

| Proposed pilot metric | Initial experiment budget | What to measure |
|---|---|---|
| Catalogue or project detail | p95 under 300 ms server-side | Gateway, authorization, pool wait, SQL and serialization |
| First page of history | p95 under 500 ms server-side | Rows examined, bytes returned, sort and disk reads |
| Mutation accepted | p95 under 750 ms server-side | Lock wait, commit, audit and idempotency |
| Job completion | Establish baseline by operation | Queue age, attempt count, adapter duration and reconciliation |

These are design hypotheses, not measured results. Include network and rendering in a separate end-to-end journey. For example, 1,000 active users each making six requests per minute produce 100 requests per second on average. A 3× burst gives 300 requests per second. At 200 ms mean residence time, Little's law suggests about 60 concurrent in-flight requests under steady conditions. This is an illustrative sizing exercise. Allocate capacity from the measured mix per API.

**Order of optimization**

1. Identify contention. The current transaction helper takes one advisory lock, including many reads. Measure blocked time first. Replace it only with explicit row locks in deterministic order, isolation tests and reconciliation evidence.
2. Bound result sets. History currently returns all rows. Introduce contract-versioned cursor pagination on project and descending creation time plus ID. Audit can use project and descending event ID. Inspect existing indexes and compare query plans before adding any.
3. Cache versioned static assets and public catalogue metadata only after defining invalidation. Never cache bearer responses at a shared edge. Keep ACLs, secrets, placement and quota on authoritative reads.
4. Scale only the constrained process. The current 20 database clients can request up to 40 pool connections in split mode before tests or maintenance. Set a global database budget before adding replicas. Use a read projection for historical dashboards with visible freshness.
5. If search demand warrants it, feed a tenant-filtered index from committed changes. Recheck access at query time. Monitor lag, deletion propagation and rebuild duration. Redis, Kafka, a CDN and external search are options requiring separate justification.

## 6. Deep dive | Compliance and governance

The UK, Nigeria and US are discovery markets. Market entry, legal entity, processing role, country of storage and support access are separate decisions. This is an engineering evidence plan. No jurisdiction is cleared for launch.

| Data or control | Design and acceptance evidence | Owner |
|---|---|---|
| Identity and membership | Document purpose, authorized roles and revocation. Test a revoked actor and cross-project object lookup. | D16 |
| Secrets and backups | Keep keys separate from release artifacts. Test metadata-only access and clean restore. Never log request bodies or credentials. | D16, D15 |
| Learning progress and certificates | Minimize recipient disclosure, define verification audience, correction and expiry. Review age groups and institutional use before a pilot. | D22, D16 |
| Audit and usage | Define retention, deletion exceptions, legal hold and access reviews. Preserve actor and correlation evidence. Keep simulation charges distinct. | D14, D19 |
| Processing location | Record primary, standby, logs, backups, analytics, support access and every onward transfer. Require an approved placement policy before moving a shard. | D02, D10 |
| Release and incident response | Verify package provenance, schema compatibility, rollback, alert ownership and escalation contacts. Run a timed incident drill. | D12, D13, D17 |

For each market, obtain local review of privacy notices, data rights, processing agreements, transfer arrangements, retention, breach response, education use and paid-service terms. US review must specify target states and customer sectors. Use the existing [business model](../product/BUSINESS_MODEL.md) and [Nigeria discovery](../product/NIGERIA.md). Record owner, evidence, review date and outstanding risks before processing customer data. Database constraints complement access checks. Unique membership, scoped idempotency and generation checks enforce specific invariants. They cannot establish regulatory compliance by themselves.

## 7. Database sharding decision

**Decision for this stage.** Keep one writable PostgreSQL database. Use schemas for ownership and grants. A schema on the same server provides no independent write capacity. Table partitioning can improve pruning and lifecycle management. Replicas offload suitable reads. Sharding distributes authoritative records across separate writers and introduces routing, recovery and transaction costs.

**Decision gate.** Require repeated load tests after query tuning, bounded history, lock improvements and pooling. Document which limit remains, cost of scaling up, projected data growth and largest-tenant skew. A mandatory placement boundary is a separate trigger. Require a tested restore, migration rehearsal, rollback and named operational owner before moving live data.

| Record family | Candidate locality | Constraint |
|---|---|---|
| Project, membership, quota, instance, disks, leases, idempotency, operations | Project ID inside its approved home cell | Co-locate every row needed to admit a request. Include project in uniqueness and routing checks. |
| Hosts and capacity | Exactly one owning cell per physical host | Two shards must never independently decrement the same physical capacity. |
| Accounts, session revocation, region directory | Authoritative identity and routing control plane | No stale replica can grant access. Avoid global joins on the request path. |
| Academy progress and assessments | Learner ID or institution after tenancy is settled | Certificate IDs need an opaque directory entry. Avoid broadcasting verification queries. |
| Events and historical usage | Project plus time partition within its home cell | Deduplicate by source cell and immutable event ID. Aggregate asynchronously with visible freshness. |

**Routing.** Authenticate first. Resolve an authorized project to an approved region and an immutable virtual bucket. A versioned directory maps bucket to cell. Keep the bucket count independent of physical shard count. Reject stale routing epochs on writes at the source and destination. A supplied project ID never grants access. Routes such as /v1/operations/{id} need a trusted operation-to-project directory and a fresh membership check. Use a separate directory for user project listings. Avoid scatter-gather across every shard.

**The capacity trap.** Suppose two shards each see the same 512 MiB free on one node. Both could admit a 512 MiB request. The preferred design assigns the node to a single cell, so one database transaction owns both project and host ledgers. If shared hardware becomes essential, first design a single authoritative reservation service with fenced leases, idempotent confirmation and reconciliation of uncertain allocations. Never release a reservation solely on timeout.

**Moving a bucket.** Choose an eligible target, record source epoch and copy a consistent snapshot. Replay changes to a watermark. Compare counts, keyed digests, effective permissions, outstanding jobs and reservation totals. Drain active work or leave it pinned. Fence source writes, apply the final delta, verify and switch directory epoch atomically. A stale client must refresh. Before any destination write, reversal can restore the fenced source under a newer epoch. After destination writes, require reverse replication and reconciliation before switching back. Retain source evidence until recovery approval.

**Skew and growth.** Compare maximum to mean request rate, bytes, write volume and pool wait by cell. A large project can dominate a balanced project-count distribution. Isolate that project into a dedicated cell or separate append-only history by time before splitting its transactional ledger. Run the synthetic drill in this repository for routing evidence only. It does not move production data.

### 7.1 Synthetic sharding drill

Run `npm run sharding:drill`. This deterministic model hashes 10,000 fictional project IDs into 256 buckets, then reassigns 85 buckets to C. One project carries 10,000 request units. Each other project carries one.

| Cell | Initial projects | Final projects | Final request units | Request share |
|---|---:|---:|---:|---:|
| A | 5,071 | 3,428 | 3,428 | 17.14% |
| B | 4,929 | 3,337 | 3,337 | 16.69% |
| C | 0 | 3,235 | 13,234 | 66.17% |

The move changed the placement of 3,235 projects. C received 32.35% of projects and about two thirds of demand. A count-based plan would hide overload. Use measured request cost, bytes, lock time and working set to select buckets. Reserve headroom for failure. In this scenario, isolating the hottest project or reducing its dominant query cost deserves evaluation before adding another evenly sized shard.

The simulated gate accepted zero stale destinations and zero mismatched pools. Tests also reject obsolete epochs after a rollback. This is an in-memory calculation. No physical database traffic, replication, migration, failover or throughput was measured.

## 8. Expansion review

Every API needs a department, route contract, data access list, on-call path, failure policy, synthetic test, deployment selection and rollback evidence. Begin with per-service metrics, then aggregate by function without averaging percentiles. For each expansion decision record demand, saturation, failure cost, alternatives, cost and rollback. The next production gates are independent backup and restore, isolation review, measured workload tests and failure drills. Live pairing, physical provisioning and customer workloads stay disabled.

### Operator view

Run `npm run departments` to list all services grouped by owner or `npm run departments -- D07` to compare Compute and Library. D16 covers Identity, Memberships and Secrets. D22 covers Academy and Certificates. An unreachable service remains visible and causes a nonzero exit. Use the same interval and request mix to compare releases.

Each API reports completed requests, 5xx responses, denied service credentials, elapsed time and p95/p99 of the last 512 completed requests. Internal probes are excluded. Gateway timing includes its upstream wait. Avoid summing edge and downstream counts. A missing sample is unknown, never zero latency. Private reports and the worker need job-level indicators beyond HTTP probes. These local process counters reset on restart and do not replace a durable monitoring system.
