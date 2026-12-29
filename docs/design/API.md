# API contract

OpenAPI 3.1 source is generated from `packages/contracts/schemas.ts` and `scripts/generate-contract.ts`; committed output is `packages/contracts/openapi.json`. Run `npm run contract:generate` after changes. `contract:check` compiles component schemas and checks operation IDs, required path parameters and mutation key declarations; it is a targeted check, not a complete OpenAPI conformance certification.

Base URL: `http://127.0.0.1:4310`. Bearer token: local `.env` value. Do not put tokens in URLs or commit them. API responses contain correlation IDs in the response header and error envelope. Payload limit is 8 KiB. Non-JSON nonempty mutation bodies are rejected. Cross-origin browser requests are rejected; no CORS access or cookies are enabled.

| Route | Behaviour |
|---|---|
| GET /healthz | Database reachability and simulation mode; public on loopback |
| GET /v1/catalogue | Approved synthetic image/flavour |
| GET /v1/projects | Owned projects only |
| POST /v1/projects | Idempotent create, 201 |
| GET/POST /v1/projects/{projectId}/instances | List / accept simulated create, 202 |
| GET/DELETE /v1/projects/{projectId}/instances/{instanceId} | Observe / accept retained-volume deletion |
| POST /v1/projects/{projectId}/instances/{instanceId}/actions | start, stop or restart, 202 |
| GET /v1/projects/{projectId}/volumes | Attached and retained volume metadata |
| GET /v1/operations/{operationId} | Owned operation state and safe error |

Every mutation requires an 8–128 character Idempotency-Key matching `[A-Za-z0-9._:-]+`. Scope includes actor, method and complete project/resource route. Hash canonical validated input with defaults; same key/input returns the original result, different input conflicts. Operation replays expose current state. Authorize before replay, including revoked actors. Unknown allocations keep replay records/reservations. A transport failure is retried using the same key, not a newly invented one; the console preserves pending keys in memory until a definitive non-server response.

| HTTP | Code / meaning |
|---|---|
| 400 | INVALID_JSON |
| 401 | UNAUTHENTICATED, including inactive actor on protected data operations |
| 403 | FORBIDDEN cross-origin request |
| 404 | NOT_FOUND route/resource; out-of-scope objects concealed |
| 409 | IDEMPOTENCY_CONFLICT, RESOURCE_BUSY, INVALID_STATE, QUOTA_EXCEEDED |
| 413 | PAYLOAD_TOO_LARGE |
| 415 | UNSUPPORTED_MEDIA_TYPE |
| 422 | VALIDATION_FAILED input or missing/invalid key |
| 500 | INTERNAL_ERROR, safe message and correlation ID |
| 503 | CAPACITY_UNAVAILABLE or NODE_UNAVAILABLE |

Rate limiting (429), pagination, production sessions, admin endpoints, user cancellation and project deletion are not implemented. No real VM credential or connection endpoint exists. Catalogue and health are not proof of guest runtime readiness.

### Operator monitoring

The operator-only status response includes `attention`, a read-only list of up to 20 simulated operations. Exhausted retries come first, then oldest creation time and operation ID. Counts cover the full queue. CPU and RAM are current compute reservations. Null means no reservation row. Disk is tracked separately.

- **delayed** — queued for at least 30 seconds. Check worker polling and queue age.
- **retry_wait** — uncertain result with an active lease. Wait for expiry.
- **retry_due** — expired lease with attempts remaining. Check for a fresh worker poll and a new attempt.
- **exhausted** — fifth attempt returned an uncertain result or its running lease expired. Correlate operation ID with the project audit trail and compare desired and observed state. Preserve reservations until reconciliation confirms the outcome. Never submit duplicate creates to clear an alert.



GET `/v1/status` returns the local simulation report across all projects. Only the active development operator can read it. Missing credentials return 401 and the other development identity receives 403. The console requests a new snapshot five seconds after each response. See the root README for thresholds and recovery steps. The public health check exposes no queue or capacity data.

### Project activity

Authenticated project members and owners can read GET `/v1/projects/{projectId}/operations` and GET `/v1/projects/{projectId}/audit`. Both return an items array. Nonmembers receive 404. Operation rows show current state, attempts and completion, ordered by creation time descending with ID as the tie breaker. Audit entries use descending event ID. Deleting an instance keeps both histories.

Project creation and accepted instance requests use the HTTP request correlation ID. Worker outcomes use the operation ID and identify the initiating actor. Unknown outcomes and exhausted retries are logged from this release onward. An interrupted worker may leave no outcome event. The log does not capture every access or denied request and database administrators can change it.

The console filters snapshots locally and displays ten additional records per click. Refresh activity retrieves changes made by other sessions. Add server-side pagination and a retention policy before scaling beyond local development.

### Project reservations and limits

GET `/v1/projects/{projectId}/usage` returns the project's current reservations, limits, edit permission and newest 20 snapshots. CPU counts virtual cores. Memory and disk use MiB. Each sample includes limits at the time. Migration 003 takes one baseline for existing projects. Subsequent samples cover create and start requests, confirmed stops and deletions, and quota changes. An unknown outcome keeps the reservation. These records cannot establish actual utilization or billable duration.

POST `/v1/projects/{projectId}/quota` replaces all three positive integer limits (cpuLimit, memoryLimitMiB, diskLimitMiB). Only the local operator can change an owned project. Use a fresh Idempotency-Key per change. A replay returns the saved response. Read usage again for current values. Updates below reservations or above node capacity return 409. Project limits do not guarantee shared capacity. The last successful edit wins across tabs. Changes, audit events and snapshots commit together.

## Local account API

All roles use a Bearer key. GET `/v1/me` returns the authenticated profile. The operator can list managed accounts through GET `/v1/accounts` and POST a username and action (create, rotate or disable) to that path. Rotation reactivates disabled accounts. Only the initial create or rotate response carries the plaintext key. Replays return a null key.

Owners can GET `/v1/projects/{projectId}/members` or POST a username and role (viewer, editor or remove) there. Use an Idempotency-Key for each mutation. Membership changes are project audit events. Account events have no project and remain operator database records. Nonmembers receive 404 and insufficient roles receive 403. See the root README for the permission matrix.

## Simulated networking and persistent disks

GET `/v1/projects/{projectId}/networks` lists subnets and their leases. GET `/v1/projects/{projectId}/volumes` includes disk names and the boot flag. Owners and editors use POST `/v1/projects/{projectId}/infrastructure` with an Idempotency-Key. Each successful change writes a project audit event.

| action | Additional fields |
|---|---|
| createNetwork | name |
| createVolume | name, sizeMiB |
| connect, disconnect | id of network, instanceId |
| attach, detach | id of disk, instanceId |
| deleteNetwork, deleteVolume | id of unused resource |

Projects have separate simulated address spaces. Each network receives a /28 from the project's pool beginning at 10.42.0.0, with host offsets 2 through 14 available. Instances begin disconnected. A stopped, idle instance can join one network and attach multiple exclusive data volumes. Restart preserves the address. Confirmed deletion releases it and retains disks for reuse. A boot disk stays attached until its instance is deleted. Deleting a detached disk permanently removes its metadata.

The allocations view uses volumes for disk totals and reservations for compute. The original disk_mib field on reservations describes the initial allocation only. Simulation persists metadata without configuring host interfaces, routing packets or storing guest disk contents.

## Project launch library

GET `/v1/catalogue` returns the approved simulated images. GET `/v1/projects/{projectId}/library` lists immutable saved configurations for members. Owners and editors use an Idempotency-Key with each POST below.

| Project path | Action | Fields |
|---|---|---|
| /library | template | name, imageId, dataMiB (zero omits the extra disk) |
| /library | image or snapshot | name, instanceId of an idle stopped source |
| /library | remove | id of a saved item |
| /launch | launch | name, id of a saved item |
| /launch | clone | name, id of an idle stopped instance |

A successful launch returns 202 and a pollable operation. Admission checks the full fresh disk allocation and compute against project and node limits in the same transaction. Launch provenance stays on the instance after a source is removed. Neither network leases nor volume IDs are shared. Machine images capture the catalogue selection only. Snapshot and clone configurations include attached data disk metadata. No guest bytes are stored or restored.

## Simulated applications

GET `/v1/catalogue` includes containerImages. GET `/v1/projects/{projectId}/applications` lists current containers. GET `/v1/projects/{projectId}/applications/{appId}/history` returns up to 20 deployments and 100 log messages, newest first. Project viewers can inspect both. Responses include variable names only.

Owners and editors POST to the collection with an Idempotency-Key. These local simulation changes complete synchronously and return the application ID, revision and state.

| Action | Additional fields | Effect |
|---|---|---|
| create | name, image, environment | Start revision 1 |
| deploy | id, image, environment | Replace container and entire environment, then run |
| rollback | id, revision | Start a new revision copied from an earlier one |
| stop, start, restart | id | Change lifecycle without changing revision |
| delete | id | Remove a stopped app and associated deployments and logs |

Environment is an object with at most 32 uppercase names and single-line string values of up to 256 characters. The overall 8 KiB request limit applies. Use test data only. Values persist in local PostgreSQL until app deletion. The log feed is synthetic, with no real stdout, stderr or secret management.

## Local data services

All paths below are relative to `/v1/projects/{projectId}`. POST requests require Idempotency-Key.

| Path | Behaviour |
|---|---|
| GET /data | Store metadata and owner-only secret metadata |
| GET /data/{storeId} | Entries and the latest seven recovery points. Stopped databases return no entries. |
| POST /data | Owner or editor actions from DataInput |
| POST /secrets | Owner-only create, rotate and delete |
| GET /secrets/{secretId} | Audited, uncached owner-only plaintext reveal |

Create a database or bucket with action database or bucket and name. Other actions take the store id. Use put with key and value (text for databases, base64 for objects), removeEntry with key, start or stop for databases, or delete to remove an inactive database or a bucket including its backups. Each store accepts 64 keys. Text values are limited to 6,000 bytes and decoded objects to 4,096 bytes. The existing request size limit applies.

Use backup for an immediate recovery point. Schedule with action schedule and interval off, hourly or daily. The simulator worker checks every five seconds for the oldest due store and makes one transactional copy per check. Missed intervals coalesce into one copy on resumption. The next run is calculated from execution time. The seven most recent manual and automatic copies share retention. Restore takes backupId and a fresh name. It creates a separate unscheduled store. Restored databases start stopped.

The local vault uses Web Crypto AES-GCM with project and secret IDs as associated data. A separate keyed digest is used for secret request replay matching. The owner-only local key file is outside PostgreSQL. A process with access to both files and database can read values. No external key service, application injection or off-device recovery is implemented.

## Academy

GET `/v1/academy` returns the signed-in learner's course material, lab actions, first completion timestamps and unexpired session. POST to that path with an Idempotency-Key. Use begin with lab, run with session id and step, or reset, check and end with session id. Fetch current state after a mutation. A repeated key returns the original notice without rerunning the step. The API accepts no client-provided grade or resource state.

The server checks the current actor and session ID on every new action. Expired sessions disappear from reads immediately. The worker removes expired rows on its five-second maintenance cycle. Completion checks and progress writes share a transaction. Lab states are training metadata, independent of the project resource tables.

### Learning paths and grading

GET `/v1/academy` includes learning paths, course questions and choices, the signed-in learner's scores and issued certificates. POST `/v1/academy/learning` with an Idempotency-Key. Action path accepts delivery, operations, access, storage or reliability in the path field. Actions quiz and assessment take a course ID and ordered array of zero-based answer indexes. Submit three answers for a quiz and four for a final. Each submission returns a score notice and feedback. Only the server grades attempts and checks prerequisites. Certificate issuance and the passing attempt commit together, with one certificate per learner and course.

GET `/v1/academy/certificates/{certificateId}` requires authentication. An exact match returns the ID, recipient, course title and UTC issuance time. Unknown and malformed IDs return 404. Anyone signed in with the ID can verify the local record without access to grades or lab progress.

## Physical host registry

Operator-only GET /v1/hosts lists manual assessment, connection, latest sample and lastSeen. A registered host always has schedulable=false. The simulator never reads this table. Local database administrators import a sanitized schemaVersion 1 manual_assessment with `npm run host -- register LABEL FILE`. The same label keeps its UUID. Reimporting the same projection is a no-op. Older or conflicting same-time reports fail. Keep hardware inputs in .local/.

The [Windows agent guide](../../apps/host-agent/README.md) covers enrollment. A separate loopback mTLS receiver accepts only POST /agent/v1/hosts/{id}/heartbeat with application/json up to 2048 bytes. The exact client leaf SHA-256 binding is checked before accepting version 1 telemetry. See telemetry in packages/control-plane/hosts.ts for the strict field schema. Timestamps must be within 60 seconds. Replaying the latest identical sample returns 200 without advancing lastSeen. Reused IDs or older samples return 409, invalid samples 422 and unbound identities 403. A successful response contains only accepted=true. Online becomes stale after 90 seconds. Registration, pairing, revocation and accepted sample IDs persist in host_events. This development log has no automatic retention policy. Limit use to supervised trials.

### Windows Time evidence

The offline time import accepts two optional fields together, `intervalStartUtc` (UTC ISO timestamp with milliseconds) and `intervalResult`. Both appear in the operator readiness export. Older observations show `unverified`. A successful exchange following standby can still have an interrupted interval.

- Use `automatic` only after reviewing the adaptive peer countdown, a new successful sync during the interval, and Windows event history for the entire interval. Exclude standby, resume, manual sync, rediscovery and service restarts.
- Use `interrupted` when an interruption occurred, even if Windows later recovered.
- Use `no_sync` when the monitored deadline passed without a new success. Omit both fields if evidence is incomplete.

The Mac validates timing and status consistency. The operator supplies the event review. The interval result describes that observation only and never authorizes pairing or scheduling.


The Mac operator imports a sanitized Windows observation with `npm run pairing -- time HOST_UUID JSON`. Supply hostId, observedUtc, lastSyncUtc (nullable), source, leap, stratum, error and optional polling (fixed or adaptive). Use ISO UTC with milliseconds. Do not include full Windows diagnostics, private keys or network addresses. The command records local evidence only and never contacts or configures the Dell.

GET /v1/hosts and the local pairing report include windowsTime. The latest 120 observations are stored under .local/pairing. A report expires after five minutes. A nonzero error, invalid stratum or leap warning prevents a healthy result. Repeated snapshots with the same last successful sync count once. Source or polling changes, failures and backwards sync timestamps reset the count. Multiple exchanges do not by themselves prove automatic scheduling. Confirm a new last-sync timestamp after the scheduled poll with no forced sync in between. A photo, a relay estimate or an accurate independent time reading cannot override a Windows Time error. This status is diagnostic only.

### Host evidence review

GET `/v1/hosts/{hostId}/readiness` requires an operator. The response includes the latest 20 clock observations and 20 selected host events, newest first. It reports the last local preflight results without exposing file paths, key fingerprints, certificate bodies or raw command output. Clock evidence ages from its original sample. Re-running the preflight cannot extend it. SSH and certificate checks are snapshots that expire after five minutes. Windows trust, account restrictions and approval remain manual. No read or download can authorize pairing or scheduling.

The memory trial uses authenticated samples from the latest binding only. At least 3,072 MiB must remain available across 300 seconds of readings, using the shortest of receiver elapsed time, host timestamps and host uptime. A gap beyond 45 seconds, a restart or a low sample breaks the qualifying run. This is evidence from discrete measurements, not a guarantee between samples. Offline imports and simulated quotas never qualify. Meeting the threshold does not approve a VM.

### Project capacity and cleanup preview

GET `/v1/projects/{projectId}/usage` includes a capacity estimate for a basic sim-tiny instance with no additional disks. Available slots are capped by both project headroom and the simulation node. A paused node reports zero. This is an estimate with no reservation. Placement checks capacity again when a workload is submitted.

GET `/v1/projects/{projectId}/cleanup-preview` is owner-only. It models stopping settled compute and keeping the project. It never creates an operation. All disk reservations and unknown or pending VM allocations remain counted. The preview lists instances, applications, databases and volumes with aggregate counts for stores, backups, schedules, networks, IP leases, library items and secrets. It does not return secret values, environment variables or store contents. Refresh the snapshot after state changes. No project deletion endpoint is exposed.

### POST /v1/hosts/{hostId}/previews

Operator-only local import with Idempotency-Key. Supply PreviewPacket with kind cloud-frame.preview.v1, the matching hostId and one version 1 sample. Limit 8 KiB. Returns a PreviewReceipt on success. Reusing a key with identical data returns the original receipt. An identical sample with a different key returns stored=false. Conflicting samples or key reuse return 409. Invalid host binding or fields return 422. No live admission is possible. In Postman replace both host identifiers with the registered UUID and use a real preview instead of the example values.

## Department monitoring

GET /v1/status/departments requires local operator authentication. A single failed probe leaves other results available. Each department includes its ID, title and services. Missing measurements return null. The response excludes credentials, socket paths and raw error details. See [monitoring rules and provider comparison](CLOUD_COMPARISON.md#4-department-monitoring).
