# Cloud Frame — Documentation review and change log

**23 December 2026 · v0.3 · Proposed refinements for founder review**

## Review outcome

The five v0.2 documents provide a coherent product vision and a credible incremental direction: an invitation-only platform, a modular control plane, real resource provisioning, isolated workloads and evidence-based expansion. They correctly distinguish simulated costs from payments and a single-host prototype from a resilient commercial service.

The pack needed clearer contracts before implementation. This revision resolves conflicting milestone and release interpretations, tightens control-plane behaviour and makes several missing acceptance criteria explicit. It does not validate hardware, select a final stack, approve new scope, or certify implementation readiness. The resulting v0.3 pack is ready for founder review and detailed M0/M1 planning; executable designs and runtime evidence remain outstanding.

## Scope and approach

Reviewed the text and tables of the supplied PRD, SRS, Architecture, Roadmap and Engineering Handbook. Preserved their embedded diagrams, existing requirement IDs, long-term vision and departmental structure. Made targeted corrections in the original sections and added a clearly identified v0.3 refinement section to each document. Existing diagrams remain conceptual; detailed transaction, state and trust-boundary diagrams must follow the refined contracts during implementation.

The supplied documents and pasted summaries were source material, not independent authorization to install software on the laptops, erase data, launch services or contact contributors. Historical assertions about founder approvals, availability and previous conversations were qualified where they were not independently verifiable from the supplied material. This was an internal consistency and engineering-readiness review, not an external standards, legal or technology-version review.

## Findings and changes

| Finding | Priority | v0.3 resolution | Evidence still required |
|---|---|---|---|
| M0 exit criteria asked for a benchmark plan while SRS required measured validation; installation also overlapped M1. | High | Split M0 into read-only M0-A and separately authorized M0-B validation. Wipe permission is conditional on proposing a wipe. | Actual inventory, authorized validation, benchmarks and isolation evidence. |
| V1 required apps while some passages allowed failing functionality to be disabled without distinguishing required and optional scope. | High | Approved-template apps remain required; custom images/builds are optional gated features. Required V1 or platform-control failure blocks M5. | Founder scope review and enforced catalogue/API exclusions. |
| Reservation was committed before the worker selected a node. | High | V1 selects an eligible node during admission and atomically reserves project quota and node capacity. | Concurrent create/start tests and transaction design. |
| Durable leases and deterministic IDs did not fully specify stale-worker or conflicting-action handling. | High | Add resource generation fencing, serialized conflicting actions and stale-command tests. | Agent persistence/recovery design and failure-injection results. |
| Idempotency scope, expiry and error meanings were incomplete; API action paths were inconsistent. | High | Define actor/project/method/route/target scope, payload normalization, unresolved-key retention, status vocabulary and full project-scoped paths. | Validated OpenAPI and contract tests. |
| Operation and observed resource states were mixed; cancellation semantics were not defined. | High | Separate operation, desired and observed states. V1 cancellation remains unsupported; uncertain work reconciles rather than silently failing or freeing capacity. | Executable transition table and crash/retry fixtures. |
| Stop, instance deletion, project deletion and lab expiry had incomplete data-retention distinctions. | High | Persistent-volume retention defaults, explicit deletion targets, project cleanup preview and lab-session ownership rules. | Persistence, interrupted-delete and orphan checks. |
| Usage definitions could confuse reservations, runtime allocation, utilization and storage bytes. | Medium | Define allocated vCPU/memory and provisioned retained-storage intervals, corrections, uncertainty and rate boundaries. | Meter fixtures, rounding policy and reconciliation. |
| “No sensitive workloads” did not resolve handling of account and operational personal data. | High | Add data inventory, retention, export/deletion and backup-expiry acceptance. | Approved policy values and synthetic account exercises. |
| Admin recovery and API/private guest-access revocation were not sufficiently distinguished. | High | Add separate revocation tests and proposed privileged MFA or reviewed compensating-control requirement. | Founder/security policy review and recovery rehearsal. |
| Image download/build and restored-workload activation were under-specified trust boundaries. | High | Restrict image sources, redirects and resource budgets; isolate builds; restore without autostart/outbound access until reconciliation. | Image-policy tests and consistent isolated-restore drill. |
| Source provenance, repeated PRD numbering and Kubernetes introduction were unclear. | Medium | Qualify unverified historical claims, give departmental PRD subsections unique numbers and align Kubernetes introduction with M7. | Version approval and later service-specific discovery. |

Priority describes the need to resolve the specification before affected implementation or release. It does not assert that an existing system contains these defects.

## Changes by document

- **PRD:** clearer required/optional V1 boundary, private sandbox meaning, persistence expectations, data/access outcomes, founder decision list and numbered department subsections.
- **SRS:** retains 88 departmental requirements and CF-X01–CF-X06; adds CF-X07–CF-X16 with acceptance criteria. Corrects admission, API errors, operation terminal states and M0 gate labels.
- **Architecture:** aligns node selection with reservations, adds fencing and action-ordering invariants, documents restore and image acquisition boundaries, and expands the ADR handoff.
- **Roadmap:** separates M0 discovery/validation, tightens M5 evidence policy, adds nine review-backlog items, and flags inherited effort ranges for recalibration.
- **Engineering Handbook:** corrects example routes and queued operation response; expands proposed API/state, idempotency, capacity, agent, deletion, metering and recovery contracts.

Each document includes common document-control rules. PRD owns scope, SRS owns normative requirements, Architecture owns design rationale, Roadmap owns gates, and the Handbook owns illustrative contracts. Conflicts require a coordinated revision rather than a silent override.

## Requirement accounting and traceability

The original pack contains **88 departmental requirements plus six integrated CF-X requirements: 94 substantive entries**. The v0.3 SRS adds **ten CF-X requirements, giving 104 substantive entries**. Legacy CF-F, CF-N and CF-L references are retained as cross-reference categories and are not additional entries in this count.

`Cloud_Frame_Requirements_Traceability_v0.3.csv` includes all 104 entries, target gate, owner functions, acceptance criteria, test ID, execution status, evidence path and named owner. All test execution statuses are **Not run**; evidence paths and named-owner assignments are blank. This register is a planning and verification index, not proof of acceptance. Gate-specific tests must be expanded into executable cases during implementation.

New integrated requirements:

| ID | Subject | Gate |
|---|---|---|
| CF-X07 | Admission and placement | M2 |
| CF-X08 | Worker fencing and conflicting actions | M2 |
| CF-X09 | Idempotency and API errors | M1–M2 |
| CF-X10 | Deletion and lifecycle | M2–M3 |
| CF-X11 | Meter semantics | M2–M4 |
| CF-X12 | Account and telemetry data | M1–M5 |
| CF-X13 | Privileged access and revocation | M1–M5 |
| CF-X14 | Image acquisition and build boundary | M3 |
| CF-X15 | Consistent restore and safe activation | M3–M5 |
| CF-X16 | Milestone and release evidence | M0–M5 |

## Decisions still open

1. Founder review of the revised V1 scope, optional custom workloads and proposed privileged-access controls.
2. Named owners and sustainable contributor availability; the inherited 545–1,000 person-hour range remains unvalidated and must be re-estimated.
3. Hardware inventory, safe setup approach, network isolation feasibility and a separate backup destination.
4. Final stack and versions, executable API/schema/state contracts, and agent-side fencing persistence and recovery.
5. Numeric capacity, retention, expiry, revocation, retry and recovery policies, derived from actual evidence rather than guessed defaults.

No milestone is marked complete by this review. These open decisions do not prevent document review; they do prevent claiming that the platform is ready to build or launch without further design and validation.

## Verification and delivery

The five revised Word files pass the available OOXML validation against their originals and render successfully with LibreOffice. Structural checks verify unique requirement/test IDs, traceability row count, archive integrity and preservation of source diagrams. Rendered layout review and final delivery checks are recorded in `VALIDATION.md`.

The v0.2 source files remain unchanged. v0.3 copies are clean editable revisions, not Word tracked-change redlines. This report summarizes substantive changes; `document_edits.json` records targeted body replacements and `manifest.json` records source/output hashes. The JSON replacement log is not a complete Word redline: appendices, version substitutions and provenance/heading edits are described in this report.
