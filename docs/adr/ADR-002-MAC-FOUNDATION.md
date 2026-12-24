# ADR-002 — Mac development foundation

Date: 24 December 2026. Status: adopted for local development only under the user's instruction to complete steps 1–5. Production selections and release approval remain open.

## Decisions

Use a Node.js/TypeScript modular control plane with PostgreSQL, matching the v0.3 candidate direction. Use the built-in HTTP server and a small static console to keep this slice inspectable. Pin dependencies via package-lock.json. Develop in `/Users/DELL/Desktop/SE/cloud_frame`; keep all source and configuration definitions on the Mac.

Use a durable PostgreSQL-backed simulation adapter instead of invoking a hypervisor on the Mac or Dell. Record the runtime mode explicitly. This lets integration tests exercise persistence, concurrency, replay, lease recovery and fencing without claiming hardware validation. Do not substitute the simulator for the real-adapter acceptance suite.

For the single-node foundation, serialize writers with a transaction-scoped PostgreSQL advisory lock taken before all mutations. This deliberately sacrifices throughput to establish correct quota/state behaviour with a small implementation. Before multi-node scale, replace this with a reviewed row-lock/order strategy and repeat concurrency/failure tests. Transactions use one acquired client, as required by the PostgreSQL driver.

Use generated local-only bearer tokens mapped to two test identities; authorize project ownership in the database on every protected data operation and replay. No production identity provider has been chosen. No invitations, roles beyond ownership, browser session cookies, password storage or public access are implemented.

## Supported subset and departures from proposed contracts

- POST project is synchronous (201), idempotent and ownership-scoped; instance mutations are asynchronous (202).
- Network ID is absent because the simulator has no network. Any additional request property is rejected. Real networking needs a versioned schema change and ownership validation.
- Instance deletion only supports retain-volume policy. Deleting selected volumes and deleting projects remain unimplemented; no silent data destruction.
- An operation retries at most five claims, then stays reconciling with RECONCILIATION_REQUIRED and retained reservations. No automatic admin override or cancellation endpoint.
- Terminal idempotency mappings are retained indefinitely in this small local foundation; bounded retention/cleanup is a later policy decision.
- The simulated adapter persists generation tombstones after deletion, rejects older generations and reconciles repeated same-generation commands.
- Database bootstrap user owns the local schema for convenient setup. Production must separate migration and runtime identities with least privilege; that requirement is not passed here.
- Initial schema has no usage ledger. Capacity reservations are not presented as billed usage or measured utilization.

## Revisit

After M0-B real-host validation: choose hypervisor/runtime and network adapters, identity solution, guest credential flow, least-privilege agent transport, runtime DB role and backup method. Before beta: complete the SRS access/isolation/recovery/telemetry/data-policy requirements. Before M6: test node loss, draining, placement transfer, persisted generation recovery and revised locking strategy.

Reference verified during implementation: https://node-postgres.com/features/transactions (same client for all statements in a transaction).
