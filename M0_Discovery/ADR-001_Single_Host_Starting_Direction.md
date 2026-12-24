# ADR-001 — Single-host starting direction

**Status:** proposed; based on the user's preference under discussion, not a completed hardware selection.
**Date:** 23 December 2026.
**Accountable function:** D02; named owner to be assigned.
**Related:** Architecture ADR-01 and ADR-05; CF-D07-R01, CF-D15-R01, CF-X15, CF-X16.

## Context

Only one Windows laptop is currently available. The user asked whether Cloud Frame should start with that laptop and a separately purchased external drive instead of dedicating two laptops. The v0.3 architecture already supports an initial single host; multi-node expansion is deferred to M6.

## Proposed direction

Use Laptop A as the sole candidate server for M0 discovery. Reserve the role of a separate external drive for backups. Select capacity/type only after inventory, protected-data sizing, available ports and budget are known. Leave Laptop B outside the initial critical path. The development workstation is separate from workload-host capacity.

No hypervisor, OS, drive product, price, purchase, installation or destructive change is approved by this ADR.

## Consequences

One host reduces initial setup and coordination work but remains a single failure point for compute and control-plane availability. An external backup drive supports recovery only when consistent backups and a successful restore have been demonstrated. It adds neither compute capacity nor automatic failover. A drive attached to the laptop does not establish an independent availability zone or an off-site copy.

Do not place live data solely on the device intended to hold its only backup. Additional storage arrangements require an explicit data/backup layout. Single-host capacity may constrain VM sizes, concurrent labs and app isolation. If safe isolation or sufficient capacity is unavailable, narrow trusted local experiments or revise the design before inviting users.

## Alternatives

- Two active hosts now: defer because the second laptop is unavailable and distributed scheduling/failure handling would add work before the first host is validated.
- One host without separate backup: usable only for appropriately disposable local experiments; cannot satisfy private-beta recovery gates.
- Hosted infrastructure: a future alternative if local hardware cannot satisfy the validated scope; no spending or provider decision is made here.

## Validation / revisit triggers

Collect Laptop A inventory; validate virtualization, power/cooling, storage and network boundaries in M0-B. Establish backup capacity and consistency methods, then restore onto an isolated target with evidence before M5. Revisit single-host operation when measured headroom, recovery needs, host failure, supported workload scope or M6 expansion justifies it.

## Approval

Founder decision: pending. Evidence links: pending. Hardware measurements: none supplied.
