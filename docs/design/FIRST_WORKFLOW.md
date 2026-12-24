# First workflow: project → instance → operation → stop/delete

## User journey

1. Open the loopback-only Mac console and enter the local development token.
2. Create a named project. Ownership is assigned from authenticated identity, never from a client-supplied owner ID.
3. Request an approved simulated image/flavour. The API validates the request and key, authorizes ownership, selects the single fixture node, checks project and node capacity, and commits resource intent, volume, reservations, operation, replay mapping and audit record atomically.
4. Receive 202 with operation ID/resource ID/status URL. Closing the browser does not discard the work.
5. Worker claims a lease and advances the resource generation. The simulator enforces generation and deterministic resource identity. Finalization checks lease ownership before publishing observed state and operation completion.
6. Stop releases CPU/RAM only after the adapter result confirms stopped; disk remains reserved. Start reacquires capacity and may be rejected even if it previously ran.
7. Delete marks the simulated instance deleted and retains its volume. The console explains this before confirmation. The tombstone prevents stale commands from resurrecting it. Volume deletion is not yet supported.

```mermaid
sequenceDiagram
    participant U as Local console
    participant A as API
    participant D as PostgreSQL
    participant W as Worker
    participant S as Simulated adapter
    U->>A: POST instance + idempotency key
    A->>D: Authorize, reserve and persist in one transaction
    D-->>A: Committed intent and operation
    A-->>U: 202 + operation ID
    W->>D: Claim lease and advance generation
    W->>S: Apply deterministic resource command
    S->>D: Persist simulated state and generation
    W->>D: Verify lease, finalize observed state
    U->>A: Poll operation and resource
    A-->>U: Observed result (simulation)
```

## States

| Entity | States and transitions |
|---|---|
| Operation | queued → running → succeeded; uncertain result → reconciling → running after lease expiry; fifth uncertainty remains reconciling for investigation |
| Desired resource | running, stopped, deleted |
| Observed resource | absent, running, stopped, unknown, deleted |
| Volume | attached → retained on instance deletion; stop preserves attachment |

`failed` is reserved in the contract/schema but no terminal-failure cleanup path is implemented. A timeout never proves absence. Conflicting new actions return RESOURCE_BUSY while an operation is active; identical key replay is checked first after authorization. Restart requires running state. Repeated start/stop in the already-target state is permitted and remains audited/idempotent at the operation level.

## Failure evidence

Tests include concurrent distinct/duplicate requests; lost response after simulated allocation; a paused worker resuming after another worker completed a newer generation; an old create arriving after deletion; capacity rejection after stop; revoked identities; and cross-project reads/mutations/polling. These verify control-plane behaviour against persistent simulated state. They do not verify guest isolation or real disk contents.
