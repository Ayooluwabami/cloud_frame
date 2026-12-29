# Dell-01 • supervised first boot preparation

**Offline review only.** No authorized downloads, extraction, VM creation, boot, live telemetry or pairing. The Mac owns the records. The Dell remains a standard-user candidate.

## Acquisition worksheet

Run `python3 scripts/prepare-media.py` on the Mac to print the five source URLs and package SHA-256. This command makes no network requests. The version snapshot is from 29 December 2026. Recheck upstream versions, release status, signing keys and revocations before future acquisition. If a version disappears or changes, stop and review a new pin.

- [QEMU for Windows](https://www.qemu.org/download/) lists installer and MSYS2 options. The [MSYS2 UCRT64 QEMU package](https://packages.msys2.org/package/mingw-w64-ucrt-x86_64-qemu) is a candidate archive, version 11.2.0-1. Its [repository](https://repo.msys2.org/mingw/ucrt64/) provides a detached signature. This package alone is incomplete. Inventory and pin all runtime dependencies recursively from a consistent UCRT64 snapshot. Authenticate each dependency and firmware source before extraction. Do not mix unrelated DLLs or run installation hooks.
- [Debian amd64 media](https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/) lists Debian 13.8.0 netinst. Keep the ISO, SHA512SUMS and SHA512SUMS.sign together. Verify against independently authenticated [Debian CD signing keys](https://www.debian.org/CD/verify). Never substitute a similarly named image.
- With approval for acquisition only, stage the exact five inputs locally on the Mac. Obtain an independently trusted MSYS2 packager keyring and primary fingerprint, plus a separate Debian binary keyring. The signer supplied by the archive alone is insufficient. Check with gpgv installed:

      python3 scripts/prepare-media.py --verify DIRECTORY MSYS_KEYRING PRIMARY_FINGERPRINT DEBIAN_KEYRING

Record successful output privately. A package pin is different from the extracted executable digest. Before future transfer, review archive paths and links, restrict files to a fresh private directory and produce a complete per-file hash inventory from verified packages. Recompare all files on Windows including DLLs and firmware. Check Authenticode where available and preserve Windows security controls. Do not run the package or bypass any prompt. Verify archive tooling supports Zstandard without assuming the presence of tar is sufficient.

## Dell staging

Windows Codex found Get-FileHash, Get-AuthenticodeSignature, Windows tar and Git GPG tools. No extraction was tested. Avoid C:\CloudFrame-Host\preflight for executables because other authenticated users can modify it. The existing %LOCALAPPDATA% parent is user-owned, local NTFS with no broad write permissions observed. Proposed future child: %LOCALAPPDATA%\CloudFrame\Staging. After separate approval, create a fresh child and verify actual owner, effective write permissions, no reparse points along the path and no sync before use. Stop on ambiguous access. No administrator action or ACL changes are part of this plan.

## Guest preparation boundary

The netinst ISO is installer input only. A future approved isolated build must produce a disposable 12 GiB raw amd64 disk with bootloader, serial console, minimal headless Debian, read-only root, volatile writable directories, no shared folders, no network dependency, no personal credentials, and tested local poweroff. Document package provenance, build steps and final disk SHA-256. Validate the disk separately before transfer. Do not use a physical disk or attempt an unattended installation. Bundle integrity, read-only boot support and real TCG overhead remain unknown until validated in a separate authorized environment.

## Attended rehearsal card

1. Hold until backup and independent restore, image and runtime verification, local watchdog and shutdown validation, acceptable TCG overhead and explicit trial approval. A synthetic pass clears none of these. Plug in AC, keep the lid open and verify an uninterrupted awake window. Use one operator at the Dell. Keep Codex, Defender and the local console responsive.
2. Repeat the [memory baseline and abort checks](DELL_VM_FEASIBILITY.md). Preserve the 3,072 MiB standard requirement. Record a fresh five-minute baseline, commit, paging and uptime. Review [the fixed TCG profile](QEMU_PREVIEW.md) with 512 MiB, one vCPU, no networking, no passthrough and no writable host disks.
3. Future simulated timeline starts at guest launch. Check every five seconds. Stop immediately on supervision loss, AC disconnect, failed monitoring or a critical memory event. If the serial console is absent at 180 seconds, request shutdown. Treat 180 seconds as a proposed engineering cutoff, not a measured boot time.
4. If the console appears, inspect Debian release, kernel, memory, read-only root and absence of external network devices. Record observations locally. Request graceful shutdown by 300 seconds at the latest. If shutdown is unconfirmed after 60 more seconds, retain artifacts and escalate to the operator. Never retry automatically, force Windows off, or delete uncertain state.
5. Verify the guest is off, compare disk hash and host recovery against baseline, record any paging, failures and peak overhead. A graceful stop after an abort is still a failed trial. No automatic progression to live workloads.

## Acquisition record · 29 December 2026

Download and verification authorized for this review only. The private Mac directory is .local/media-1229. No installation, guest disk creation, launch or pairing is authorized. The earlier worksheet describes the preparation stage.

- The Debian 13.8.0 amd64 netinst ISO passed the signed SHA-512 manifest. See media-receipt.json for the pinned primary key and digest. This installer is not a boot-tested guest disk.
- QEMU 11.2.0-1 and 154 declared dependencies plus ncurses 6.6-5 were verified from the MSYS2 UCRT64 repository. The direct libncursesw6.dll import was outside the declared graph. The local lock.json lists packages, hashes and declared dependencies. The signer was checked against the MSYS2 keyring and revocation list. These scripts pin this snapshot, so a different key, release or dependency set requires a new review.
- CloudFrame-QEMU-UCRT64.zip contains selected runtime files from verified packages. Compare its SHA-256 and per-file manifest with portable-receipt.json. Keep source archives, signatures and receipts for audit. The bundle is for private testing only. Neither the zip nor the archive is a Windows installer.
- From the project root, Python 3.14 with zstd support, GPG, gpgv and objdump can repeat the checks below. Use a private temporary GNUPGHOME. Verification reads archives and metadata without starting any packaged executable.

      python3 scripts/verify-portable.py .local/media-1229
      python3 scripts/inspect-portable.py .local/media-1229

The static-imports.json report records direct and transitive imports starting at the AMD64 system emulator. Review external imports against the target Windows installation. Static checks cannot verify dynamic plugins, policy permission, runtime compatibility or performance. No evidence grants boot approval.

## Version-only review and guest worksheet

Only the transfer, file validation and non-elevated version query are in scope for the current review. Preserve Windows protections. If policy blocks a file, leave it blocked. Never add the runtime to PATH, install services or pass machine, device or disk arguments during this check.

1. Verify the ZIP against portable-receipt.json using the independent Mac SHA-256. Use a fresh private user-owned child of the approved staging directory. Check ACLs and reparse points again. Never merge with a pre-existing executable tree.
2. Run the logic in apps/host-agent/preflight/Test-QemuBundle.ps1 against the extraction root. The pin covers lowercase SHA-256, two spaces, slash-separated relative path and LF for each file in ordinal path order. All 642 files must match, including firmware and ncurses. Fail on any reparse point or unexpected file.
3. Only after verification, request --version from the exact staged qemu-system-x86_64.exe in its own bin folder. Record exit, reported version and any OS warnings. Stop after the query. No other executable action or automatic retries.
4. On the Mac generate the planning worksheet with node --import tsx scripts/guest-plan.ts. This rechecks the local ISO SHA-512. Optional evidence JSON records prior observations only. Inspect missing and supervision.pending before any later review. The worksheet cannot build a disk.

Future disk design uses a disposable 12 GiB raw disk, legacy PC firmware, a single bootable Linux partition and BIOS GRUB. Require an audited offline package set for the minimal amd64 system. Plan a clean ext4 root mounted read-only with volatile changes in RAM, no swap or persistent logs, no desktop, SSH keys or network requirements. Account for overlay memory in the 512 MiB budget. Confirm the serial console at 115200 baud, guest poweroff and disk integrity in a separately authorized isolated environment. Stop if the root requires writable media, the overlay exhausts memory, or the boot needs an external network.

The first-boot checklist remains open even after a successful version query. Verify backup restoration, clean guest artifact, real TCG overhead, host power and sleep window, an independent shutdown path, latest uninterrupted memory baseline, operator presence and explicit launch approval. Do not carry forward a historic RAM pass as current evidence.

## Minimal guest preparation · Debian 13.8 amd64

The Mac can prepare the worksheet without mounting the ISO or modifying the Dell. Use Python 3.11+ and bsdtar. Keep inventory and generated evidence under the private .local directory.

    python3 scripts/audit-guest-media.py
    node --import tsx scripts/guest-plan.ts .local/exchange/dell-qemu-version.json .local/exchange/dell-173300.json

The audit checks the ISO against the signed release digest, verifies the main amd64 index against Release and checks the SHA-256 of each indexed package. Three firmware files have secondary ISO hard links. The audit reads their primary payloads. The resulting candidate manifest includes Essential, required and selected boot packages and recursively follows dependency names and alternatives. It does not evaluate Debian version predicates, maintainer scripts, conflicts or APT policy. Keep offlinePackageSet pending until an isolated Debian resolver can simulate the transaction with networking disabled. No packages have been installed. The installed-size sum excludes filesystem metadata, temporary files, package caches and generated initramfs.

### Disk blueprint for later review

| Item | Proposed design | Evidence still needed |
|---|---|---|
| Build | Separate isolated amd64 builder with an unprivileged operator, read-only ISO, disposable target only | Confirm the builder and offline APT transaction. Never map a host drive. |
| Firmware and disk | SeaBIOS, legacy PC, IDE, raw 12 GiB (12,884,901,888 bytes), MBR, 1 MiB alignment, single ext4 partition, grub-pc | Confirm BIOS boot and root UUID on a reviewed copy. |
| Kernel | 6.12.117+deb13-amd64, initramfs-tools, explicit ata_piix, sd_mod, ext4, overlay and their dependencies | Inspect generated initramfs. The modules exist on the ISO, which alone cannot establish inclusion. |
| Console | GRUB serial and kernel ttyS0 at 115200 8N1, local serial login, no automatic root login | Confirm boot messages, login and clean shutdown using an approved isolated test. |
| Volatile writes | Cleanly unmounted lower ext4 filesystem mounted read-only. Require an audited early userspace overlay before switching root, with upper and work on one bounded tmpfs. | Stock media does not include an overlayroot package. Fail closed if the overlay cannot mount. Verify lower media hash before and after. |
| Footprint | No GUI, network device, shared folders, swap, background package updates or guest credentials in the repository | Measure overlay, kernel and userspace RAM together. The 512 MiB allocation is experimental. |

The [Debian memory guidance](https://www.debian.org/releases/trixie/amd64/ch03s04.en.html) covers a text installation. The [serial boot parameters](https://www.debian.org/releases/trixie/amd64/ch05s03.en.html) describe console selection. Installation memory and steady-state guest capacity require separate measurements. The version check provides neither.

### Supervisor handoff

Use a provisional 15-minute uninterrupted AC window for the five-minute baseline, five-minute probe, shutdown deadline and operator margin. Confirm sleep policy, lid position and human supervision immediately before any approved test. Two complete 12 GiB copies plus 20 GiB host reserve require at least 44 GiB free on the destination after other staging. Recheck space before copying. Never count a single memory reading as a baseline.

Apply the earlier rehearsal card together with the memory rules. Stop on loss of AC, attendance, health or monitoring, any sample gap over six seconds, available host RAM below 1,536 MiB or commit at least 90%. Stop after 15 seconds below 1,792 MiB, at or above 85% commit, or under sustained paging pressure. Request shutdown by 180 seconds if the console is missing and by 300 seconds in all cases. Escalate an unconfirmed stop after 60 seconds. Retain evidence and prevent retries. These are review criteria only. No watchdog service or launcher is installed.

### Mac-only package and shutdown validation

Use Python 3.14 with python-debian==1.1.1 in a private virtual environment. The validator reads verified package control records and payloads in memory. No maintainer scripts are run.

    .local/guest-check/bin/python -B scripts/validate-guest.py
    node --import tsx scripts/rehearse-guest.ts

For the pinned ISO, 121 selected packages satisfy 251 Depends and 79 Pre-Depends groups. No applicable conflicts or breaks were found in 49 Conflicts and 173 Breaks groups. This is a consistency check of the selected set, not APT transaction ordering, package configuration or proof that the system boots. ACPI, tmpfs, serial console, OverlayFS, ext4, IDE modules, GRUB, serial login and systemd poweroff inputs are present.

**Open issue:** no selected initramfs hook or script referenced overlay setup. Require a separately reviewed early boot implementation and inspect the generated initramfs before claiming a read-only boot. Mount the lower filesystem read-only on a read-only disk, use separate upper and empty work directories on the same bounded tmpfs, and verify the effective root is OverlayFS. Check volatile writes disappear after a controlled restart and compare the offline disk digest after confirmed poweroff. Do not fall back to a writable disk. The simulated 64 MiB upper limit is provisional and consumes part of the 512 MiB budget.

The synthetic timeline exercises stop decisions only. A late poweroff confirmation leaves the state unresolved. A changed base digest requires operator review even after a timely stop. Never use simulated observations to set physical verification flags. Real boot, mounting, memory consumption and shutdown enforcement remain unverified.

### Mac offline build kit and early boot implementation

The earlier missing overlay hook now has a project-owned implementation in infra/guest. It is staged as guest-only templates. Do not run those scripts on either host. No guest filesystem has been built. These checks do not authorize a boot.

The initramfs build hook requests ata_piix, sd_mod, ext4 and overlay and copies BusyBox and util-linux mount. The local-premount guard requires the reviewed single IDE disk profile, /dev/sda1, read-only block flags on the disk and partition, ext4, ro, noload and skipped early fsck. The backing filesystem must be clean before sealing. Never skip integrity checks on a dirty source. The local-bottom script verifies the mount table, relocates the lower tree under /run, creates a 64 MiB tmpfs with separate upper and work directories and verifies a new marker appears only in the upper layer. A failed check holds the boot sequence and emits CLOUD_FRAME_HOLD. A successful hook emits CLOUD_FRAME_OVERLAY_READY. Neither marker proves guest poweroff. The operator still needs an independent stop path.

The isolated Mac Python environment uses python-debian 1.1.1. Running scripts/prepare-guest.py from that environment produces .local/debian-build-kit-v2 only when the destination is absent. It stages a flat local Packages.gz index, 121 verified .deb files, selection and validation records, and four guest templates. The local index is unsigned. Keep the manifest digest independent of the kit. Do not disable APT authentication. Use the official signed release metadata or a separately approved authenticated repository for any future installation. Version constraints were checked statically. The APT solver, maintainer scripts, GRUB generation and initramfs build have not run.

Version 2 supersedes the original kit, which is retained for comparison. The Debian local-premount stage precedes normal root resolution. The new guard waits up to ten seconds for the expected device and checks that a UUID resolves to /dev/sda1. GRUB supplies ro once. OS probing and PARTUUID are disabled. Confirm blkid is present in the generated initramfs before a future boot.

Static validation covered 128 files per kit and 552 dependency and conflict groups. The three Pre-Depends layers contain 97, 22 and 2 packages. APT must still resolve the full installation order in a separately approved environment.

Validate this exact kit from the repository root with the following command.

    python3 -B scripts/check-guest-tree.py 6035853cb4f1f5fa2d6b5cde0b2ac6f4f8ff08555efe3afef31c2555e717278e

An optional --root PATH accepts an already exported offline directory tree. It checks the reviewed paths, guest hook digests and permissions, pinned kernel and initrd names, constrained GRUB arguments, fstab and reserved marker. It does not interpret arbitrary GRUB programs or inspect a raw disk. The intended guest has a single root partition and no persistent fstab entries. Ensure generated boot entries match the reviewed form. Review exceptions explicitly.

Before any separately approved physical trial, inspect the generated initramfs for hook ordering, required programs, module dependencies and device naming. Confirm the boot path actually reaches both guards, the lower device cannot accept writes, the temporary upper layer disappears on restart and the offline disk hash is unchanged. Exercise overlay exhaustion and stop confirmation in an approved isolated environment. No real mounts, disk operations or shutdown actions are performed by the Mac fixtures.
