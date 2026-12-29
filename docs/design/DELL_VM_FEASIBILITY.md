# Dell-01 • reduced-memory feasibility

29 December 2026 · Offline engineering proposal · No physical launch approval

**GO for simulation. Conditional candidate for a future 512 MiB boot probe. NO-GO for physical execution now.** Keep this 8 GB (about 8,053 MiB usable) Dell as a development and diagnostics machine. No concurrent tenants, general hosting or availability commitments. A backup is outstanding. Preserve the existing standard gate, independent backup and restore verification, separate owner approval and all provisioning gates.

## Evidence

The Windows report gives 3,391 MiB initially, a 3,480 peak, 2,842 minimum and 2,959 final. Only 2 of 11 samples met 3,072. Later readings of 2,700 and 2,522 are separate snapshots. They invalidate an assumption of stable idle headroom. The 638 MiB peak-to-trough range exceeds the 256 MiB contingency. Even a nominal pass carries risk. No raw samples were reconstructed from summary statistics. Optional services together used about 15 MiB of private working set. Leave those services and security tools alone.

## Model and configurations

Start with available physical memory after Windows, Codex and security are running. Do not subtract their existing footprint twice. Budget 1,536 MiB remaining for host responsiveness, 256 MiB for additional virtualization costs and 256 MiB for variation. These are design assumptions, not vendor minima or measured overhead. The resulting 2,048 MiB allowance preserves the original 1,024 + 2,048 boundary. The reserve and contingency are deliberately separate so the monitor can signal pressure before the reserve is exhausted. Higher measured costs require a higher floor. Never discount overhead to fit a reading.

| Guest MiB | Proposed floor MiB | At 2,700 after guest and overhead | Margin at 2,522 | Margin at previous minimum | Assessment |
|---:|---:|---:|---:|---:|---|
| 512 | 2,560 | 1,932 | −38 | +282 | Conditional first candidate. Highest guest OOM risk. |
| 768 | 2,816 | 1,676 | −294 | +26 | Defer. Better guest margin but almost no tolerance for a lower baseline. |
| 1,024 | 3,072 | 1,420 | −550 | −230 | Standard reference. Highest host paging and responsiveness risk. |

For all three use one vCPU, static RAM, a separate disposable dynamically expanding 12 GiB VHDX, disconnected networking and a local console. Allow full disk growth plus host free-space reserve. No host folder mounts or physical disk passthrough. Boot a prepared headless Debian amd64 image, check kernel, memory, disk and clean shutdown only. At 512 prefer a stripped Debian system with no package updates. At 768 use text-only Debian minimal. At 1,024 use Debian without a desktop. Alpine Linux in disk mode is a possible alternative pending image-specific boot, driver and shutdown validation. No GUI, builds, database or container tests.

[Debian installation guide](https://www.debian.org/releases/stable/amd64/ch03s04.en.html) lists 512 MB minimum, 1 GB recommended and 4 GB disk without a desktop. Installer and runtime peaks differ. Avoid graphical installation at low memory. [Microsoft Debian support](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/supported-debian-virtual-machines-on-hyper-v) covers integration features. [Microsoft Dynamic Memory](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/dynamic-memory) describes host reservation, startup requirements and paging on Server. It gives no measured overhead for this Windows 11 machine. Static allocation makes the experiment repeatable. Ballooning depends on guest support and cannot ensure startup capacity. Do not count swap, compression or Smart Paging as capacity.

## Verification plan

1. Standard account only. After an ordinary reboot verify boot time and let login activity settle. Preserve normal Codex and Defender activity. Record physical available MiB, UTC, uptime, committed bytes and commit limit, page reads and writes per second, disk latency and responsiveness. Check free disk and existing virtualization capability read-only. A missing measurement is unknown. Do not flush caches or trim working sets.
2. Run the existing standard five-minute check only when at least 3,072 MiB is available. Keep its 45-second maximum gap and existing live admission logic unchanged. Experimental screening separately requires 11 or more readings at 30-second intervals over at least 300 seconds, no gaps above 35 seconds, one boot, elapsed and uptime within two seconds, every sample at or above its floor, commit below 80%, healthy applications and no sustained paging pressure. Repeat after ordinary development activity before considering a physical probe. A stale observation cannot authorize launch.
3. In a future approved rehearsal measure additional host loss beyond assigned guest RAM at boot and peak. Include hypervisor reserves, VM worker and device overhead. Raise the model allowance if the observed peak exceeds it. Revalidate after any hypervisor change. Verify guest integration and controlled shutdown first. No installation, pairing or launch is part of this review.
4. The simulated runtime expects a sample every five seconds after baseline. Stop immediately on missing or invalid evidence, gap over six seconds, clock disagreement, unhealthy Codex, security or guest, available RAM below 1,536 MiB or commit at least 90%. Stop on 15 continuous seconds of pressure (below 1,792 MiB, commit at least 85%, or sustained paging). A future collector must correlate paging with storage latency and app stalls, not treat every page fault as swapping. Unknown health must fail closed. Runtime inputs are synthetic flags. No real watchdog is installed.
5. Stop after five minutes even on success. A future independent local watchdog must request graceful shutdown on any stop, verify the guest is off, block retries and alert the operator on timeout. If shutdown fails, stop testing and escalate to the operator. Never force Windows off. Verify host recovery and preserve logs. Remove only approved disposable artifacts after shutdown and review. No automatic relaunch.

## Offline reproduction

    node --import tsx scripts/simulate-memory.ts 2522 2700 2842
    node --import tsx --test tests/vm-simulation.test.ts

Each scenario holds the input constant, assumes 60% commit and healthy applications, and models no paging. No result enters the host registry or scheduler. The simulation returns stop decisions only. The standard reference uses additional experimental screening checks for comparison and does not replace the standard test.

## First boot rehearsal

    npm run --silent host:probe -- HOST_UUID INVENTORY_JSON

The command reads an existing local memory survey and a sanitized local inventory. It does not call Windows or the scheduler. Supply hostId, observedUtc (UTC ISO milliseconds), availableMiB and diskFreeGiB for the proposed disk location. Review flags below accept only Boolean true as evidence. Leave uncertain fields null. A snapshot over five minutes old needs refreshing. Survey results are historical. Every trial still needs a new monitored baseline and explicit owner approval.

1. Verify acConnected and awakeWindow. Allow time for a five-minute baseline, five-minute probe and one-minute shutdown deadline plus setup and recovery. A ten-minute sleep timeout alone cannot assure this. Keep the operator present and avoid changing power policy.
2. Verify hypervisorPresent, managementAvailable and managementAccess independently. Require an authorized local management path usable by the standard account. Stop if elevation would be necessary. Do not start services or enable features during discovery.
3. Require restoreVerified from an independent backup and successful restore check. Budget full VHDX expansion plus a proposed 20 GiB Windows reserve after image staging. Recheck storage at the chosen location.
4. Set imageVerified only after recording the official Debian amd64 image release, boot format and provenance, checking the signed checksum manifest against independently trusted Debian signing keys and matching the artifact digest. Confirm headless console access without networking, no automatic updates or external dependencies and compatible firmware. Never use a production disk. No image acquisition occurs here.
5. Verify shutdownVerified and watchdogVerified independently before a physical trial. A local supervisor must survive console disconnection, use a monotonic deadline and confirm the guest is off within 60 seconds of a stop request. On timeout, preserve evidence, alert the operator and prohibit retries or cleanup. The simulated confirmations here do not establish these capabilities.
6. During a separately approved probe, log boot recognition, kernel, guest memory, disposable disk visibility and clean power-off. Record host availability, responsiveness and shutdown time. Treat any abort as a failed trial even when shutdown succeeds. No network, host shares, credentials, pairing or workloads.

The synthetic cases exercise expiry, critical pressure and missing observations. Times are seconds from the start of the simulated baseline. No output permits launch. The additional 20 GiB reserve, five-minute inventory age and 60-second shutdown limit are proposed engineering defaults.

## Standard-user options and test tools

Windows Codex checked the Dell on 29 December 2026 without launching a virtualizer. No existing backend was confirmed usable. Do not enable features or install software during preflight.

| Option | Evidence and decision |
|---|---|
| QEMU TCG | First candidate for a future user-level test. [Software emulation](https://www.qemu.org/docs/master/system/introduction.html) avoids hardware acceleration. QEMU was absent. A trusted user-writable build, standard-account policy compatibility, performance, RAM overhead and graceful shutdown still need verification. Assume neither installation rights nor a guaranteed boot in five minutes. |
| QEMU WHPX | [Requires Windows Hypervisor Platform](https://www.qemu.org/docs/master/system/whpx.html), disabled here. Virtual Machine Platform is a different feature. |
| WSL | WSL 2.2.4.0 present, no registered distributions. A future Linux shell test cannot validate an isolated guest boot and disk lifecycle. Skip the [elevated installation workflow](https://learn.microsoft.com/en-us/windows/wsl/install). |
| Hyper-V, VirtualBox, VMware | No Hyper-V management service or cmdlets detected. A residual VirtualBox driver does not establish an installation. No registered VirtualBox or VMware installation found. Leave drivers alone. |

The existing preflight targets Hyper-V. Keep its management checks intact. A future TCG backend needs separate executable provenance, capability, isolation and resource checks. Use no network, shared directories or external devices. Re-measure overhead before changing the memory model.

### Offline media checks

Use an independently authenticated, current binary OpenPGP keyring containing the [Debian CD signing keys](https://www.debian.org/CD/verify). Check release freshness separately. Place SHA512SUMS and SHA512SUMS.sign beside a versioned Debian amd64 netinst ISO. Run on the Mac with gpgv installed.

    python3 scripts/verify-debian.py PATH_TO_ISO PATH_TO_KEYRING
    python3 tests/test_debian.py

The verifier pins the two CD signing primary fingerprints and excludes the testing automatic signing key. It checks the detached signature and exact filename digest. Recheck media immediately before any approved use. An installer ISO cannot establish the provenance or bootability of a prepared offline disk. Keep imageVerified false until the final disk, build history and console have also been reviewed.

### Operator workflow

Save the JSON from npm run --silent host:probe to a private local file. Open Monitoring → Review readiness → Experimental Debian boot and choose the JSON for that host. The browser displays historical evidence and synthetic outcomes only. An unresolved stop requires operator review and retention of artifacts. No retry or cleanup is allowed. Rerun preflight for current evidence.

The PowerShell 5.1 fixture apps/host-agent/preflight/Test-MemoryWatchdog.ps1 accepts -Scenario Normal, Critical, Pressure, Gap, Unhealthy, Commit, Clock or Timeout. Windows Codex ran all eight in memory. Times are synthetic. No background process, physical monitor or shutdown enforcement is installed.
