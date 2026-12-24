# Future node agent boundary

No host agent is implemented or installed. The Mac simulator implements the runtime interface solely for control-plane tests.

Future authenticated commands must include operation ID, resource ID, monotonically increasing generation, explicit action and approved image/flavour/network/volume references. The agent must authorize the caller, validate an allowlist, persist fences and deterministic runtime identity, reject stale commands, and report observed state. Do not expose a general shell or the hypervisor daemon to API clients.

Reconcile after agent state loss before accepting mutations. An unknown result cannot free quota. Real compute/network/storage adapter contracts and transport credentials require ADR review and M0 validation. No remote endpoint, shared secret or Windows service is supplied in this foundation.
