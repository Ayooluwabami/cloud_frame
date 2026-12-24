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

Rate limiting (429), pagination, production sessions, admin endpoints, user cancellation, volume deletion and project deletion are not implemented. No real VM credential or connection endpoint exists. Catalogue and health are not proof of guest runtime readiness.
