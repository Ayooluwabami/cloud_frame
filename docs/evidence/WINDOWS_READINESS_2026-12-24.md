# Windows readiness handoff — 24 December 2026

Source: Windows-session summary supplied by the owner in the Mac chat. The Mac agent has not independently inspected the host or read `C:\CloudFrame-Host\Readiness.md`. Findings below are reported evidence, not independently verified measurements or permission to make changes.

## Reported observations

| Area | Windows-session finding |
|---|---|
| OS and app | Windows 11 Pro; ChatGPT with Codex installed and running |
| CPU | Intel i5-8250U, 4 cores / 8 threads |
| Memory | 8 GB installed; 635–797 MB available at inspection |
| Storage | 256 GB SSD, reported healthy, approximately 73 GB free; diagnostic method and raw results not supplied |
| Network | Wi-Fi with IPv4/IPv6 internet connectivity; household/management isolation not tested |
| Virtualization | Active hypervisor detected; VM management capability unconfirmed |
| WSL | Installed with no Linux distributions; this does not establish readiness to manage Cloud Frame guest VMs |
| Power | Sleep after 10 minutes plugged in; lid closure causes sleep |
| Backup | Independent backup not verified |
| Host record | C:\CloudFrame-Host\Readiness.md |

The available-memory and free-disk readings are newer snapshots, not a correction of the earlier inventory. The reported disk health is not a backup or recoverability guarantee.

## Proposed first experiment, not approved

Minimal Debian guest, one vCPU, 1 GB RAM, 12 GB dynamically allocated disk, NAT networking and no desktop environment. These are proposed test inputs, not validated service sizes. No guest has been launched. NAT alone does not demonstrate household, management or cross-tenant isolation; use only trusted operator-controlled activity during an approved experiment and validate permitted network paths separately.

The Windows session proposed at least 3 GB available host RAM before the experiment. Treat this as a provisional pre-test condition, not proof of sufficient sustained capacity. Record host/guest memory, paging, responsiveness and available disk during the supervised test. Stop if the host becomes unstable or constrained.

## Ordered next steps

1. Identify files/recovery material to preserve; establish an independent backup destination and verify a restore sample. Keep recovery keys private.
2. Identify memory-heavy applications read-only. Close only owner-approved applications, then remeasure; do not disable security or system services merely to free RAM.
3. Identify the existing hypervisor and management interfaces using read-only checks. Do not install or enable a second platform or change firmware based on the earlier conflicting CIM flags.
4. Propose any temporary power-setting changes needed for the test, record the current values and restoration procedure, and obtain owner approval before changing them.
5. After backup, memory, management and network-path checks, obtain approval for one supervised guest test. Record exact configuration, boot result, host impact, connectivity, shutdown and cleanup. Preserve Windows.

## Gate status

Initial Windows inspection: reported complete. M0-A overall: still incomplete, including backup and setup decisions. M0-B: not started. Real VM provisioning and invited beta: not approved. No hardware purchase, hypervisor installation, host/router setting change, OS replacement or data erasure is authorized by this handoff.

The Mac remains authoritative for source and configuration definitions. The Dell remains a prospective test/workload host; do not copy Mac secrets or simulator state to it.
