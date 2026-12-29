# Documentation index

[AWS, Azure and Google Cloud comparison across all five areas](design/CLOUD_COMPARISON.md)

## Read first

Start with [Solution architecture and requirements](design/SOLUTION_ARCHITECTURE.md), then [service operations](design/SERVICES.md).

1. [Implementation status and backlog](backlog/IMPLEMENTATION.md)
2. [First workflow and state transitions](design/FIRST_WORKFLOW.md)
3. [Mac development decisions](adr/ADR-002-MAC-FOUNDATION.md)
4. [API behaviour](design/API.md) and [OpenAPI 3.1](../packages/contracts/openapi.json)
5. [Database design](design/DATABASE.md)
6. [Windows session handoff](WINDOWS_HANDOFF.md)
7. [Verification evidence](evidence/FOUNDATION_VALIDATION.md)

## Preserved planning baseline

The original five v0.2 documents remain at the repository root. The reviewed [v0.3 pack](../v0.3/README.md) remains unchanged, with clean revisions, PDFs, change log and 104-requirement traceability register. No historical test is marked passed simply because a simulation test now exists. The implementation matrix links the subset exercised here and its limits.

The [M0 discovery kit](../M0_Discovery/README.md) remains available. Hardware inventory and owner-specific worksheets are local-only and ignored by Git. Laptop A reported 8 GB RAM and 4 cores/8 threads; the later user photo showed Task Manager virtualization Enabled. This is an owner-supplied observation, not a successful guest test. Windows preservation/backup, physical checks and network validation remain pending.

## Latest host handoff

[Windows readiness report — 24 December 2026](evidence/WINDOWS_READINESS_2026-12-24.md). Initial inspection is reported complete; backup, available RAM, VM management and test isolation remain open. No guest launch is approved.

## Ownership

PRD defines product outcomes; SRS defines mandatory behaviour; Architecture defines system boundaries; Roadmap defines gate sequencing; Handbook supplies illustrative contracts. ADR-002 records this development-only slice and its departures/deferrals. Function IDs are responsibilities, not staffed departments. Founder approval and independent assurance are not implied by authoring code or running tests.

- [Windows Time after standby](WINDOWS_TIME.md) covers recovery checks and how to distinguish a scheduled poll from a wake-triggered sync.

## Product discovery

[Nigeria market review and pilot questions](product/NIGERIA.md)

- [Worldwide business model and validation criteria](product/BUSINESS_MODEL.md)
- [Discovery protocol](product/DISCOVERY.md) and [three-market worksheet](product/discovery.csv)
- [Nigeria scenario calculator](product/economics.csv)

- [Offline infrastructure readiness and future trial gates](OFFLINE_PAIRING.md)

[Standard-user host exchange](design/USER_LEVEL_TRANSPORT.md)

[Dell reduced-memory feasibility and simulation](design/DELL_VM_FEASIBILITY.md)

[QEMU software emulation and offline provider review](design/QEMU_PREVIEW.md)

[Portable media preparation and supervised boot](design/SUPERVISED_BOOT.md)

- [Local service boundaries and department ownership](design/SERVICES.md)

- [API decomposition and gateway diagram](design/API_BOUNDARIES.md)
