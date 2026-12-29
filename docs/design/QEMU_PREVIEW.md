# Experimental QEMU provider

This Mac-only provider produces JSON for review. It has no launch adapter, process runner, download, network or provisioning path. The existing Hyper-V review remains the default. Neither provider can change the scheduler.

## Review a host

Use an existing private inventory from the standard-user review and the registered host's offline memory survey. Save the output under .local with restricted permissions.

    umask 077
    npm run --silent host:probe -- HOST_UUID INVENTORY_JSON qemu-tcg > .local/qemu-review.json

In Monitoring → Review readiness → Simulation provider choose QEMU and open the JSON. Provider selection is local to that dialog. Treat every report as historical. The synthetic cases do not use the laptop's actual RAM to simulate success. A missing observation, unknown permission or old report requires another review.

The inventory uses the same hostId, observedUtc, diskFreeGiB, availableMiB and common power, backup, image, shutdown and watchdog flags as the [boot probe](DELL_VM_FEASIBILITY.md). The TCG review substitutes its own backend checks for hypervisor detection and Hyper-V management. Only Boolean true confirms each item.

- standardUser and windowsX64 require a non-elevated x64 Windows session.
- qemuPresent and executionPermitted cover distinct checks. A PowerShell policy or file on PATH does not prove application control permits a binary.
- privateDirectory requires a local, non-synced workspace with verified permissions. Existence alone is insufficient.
- bundleVerified covers independently authenticated QEMU distribution, firmware and dependent libraries. readOnlyGuestVerified covers a prepared disk with a serial console, read-only root and volatile writable directories. An installer ISO alone is insufficient.
- tcgOverheadMeasured requires separately approved measurements. Budget for host process memory and translation cache as well as guest RAM. The existing memory allowance is provisional. Keep the 3,072 MiB standard gate.

## Offline integrity

If an approved executable copy and independently trusted SHA-256 pin become available, append the local path ending in qemu-system-x86_64.exe and the 64-digit pin to the report command before redirection. Do not derive the trusted pin from the candidate itself. No inventory flag substitutes for this comparison. The verifier checks a regular file, selected AMD64 PE32+ header fields and the streamed digest. It cannot authenticate a publisher, validate dependencies or establish permission to execute on Windows. A failed check stops report generation. Missing inputs leave a visible gap.

## Isolation and recovery

The fixed simulation permits a single x86-64 guest, one vCPU, one TCG translation thread, 512 MiB fixed guest RAM and a dedicated read-only 12 GiB raw disk copy. No backing files, passthrough, shares, NICs, automatic restart or user-provided options. A raw disk avoids a backing chain. A read-only boot requires guest preparation. This differs from the Hyper-V dynamic disk proposal. No physical files are allocated. These settings describe guest limits, not Windows host CPU or process memory enforcement. See [QEMU invocation](https://www.qemu.org/docs/master/system/invocation.html) and [TCG overview](https://www.qemu.org/docs/master/system/introduction.html).

The rehearsal covers normal expiry, critical RAM abort, lost monitoring with unconfirmed shutdown, host recovery pending and startup rejection. Preserve artifacts and request operator review on uncertain shutdown. No automatic retry or deletion. Even a complete inventory requires a fresh monitored baseline, independent restore verification and separate approval. No live pairing is necessary for this review.
