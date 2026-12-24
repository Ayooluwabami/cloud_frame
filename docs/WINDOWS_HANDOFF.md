# Windows session handoff

The owner wants authoritative source, project documentation and configuration definitions on the Mac at `/Users/DELL/Desktop/SE/cloud_frame`. The Dell is the prospective host/test machine. Do not independently recreate the application or change its architecture from the Windows session.

## Known observations

- Owner-supplied inventory: Dell Latitude 7390 2-in-1, i5-8250U, 4 cores / 8 threads, 8 GB RAM, 256 GB drive with about 63 GB free, Windows 11 Pro.
- Owner photo: Task Manager shows Virtualization Enabled. This is not an actual VM test or approved Linux-host configuration.
- The owner has not used this laptop regularly for roughly a year but may want Windows later. Preserve that option. Backup state and files-to-keep remain unknown.
- One laptop is the starting direction; a separate external backup drive is being considered. No drive has been purchased/selected in this task. Laptop B is not on the initial critical path.

## Work completed on Mac

Independent local Git repository, API/schema/backlog, local PostgreSQL development instance, simulation adapter and console. Nothing provisions real guests. Tests demonstrate control-plane logic only. Mac-specific credentials and generated data are never copied to Windows.

## Current Windows status and next work

The owner supplied a completed initial inspection summary on 24 December 2026: app running, `C:\CloudFrame-Host\Readiness.md` created, roughly 73 GB disk free, only 635–797 MB RAM available, active hypervisor but unconfirmed VM management, sleep enabled, and no verified independent backup. See the [readiness record](evidence/WINDOWS_READINESS_2026-12-24.md) for source limits and the proposed test.

Next: verify backup/restore, identify memory-heavy applications and remeasure after owner-approved closures, confirm existing virtualization management read-only, and review test network paths. Propose any necessary temporary power changes with a restoration plan before requesting approval. The 1 vCPU / 1 GB RAM / 12 GB Debian guest and 3 GB free-host-memory condition remain provisional proposals. NAT is not proof of household isolation. No VM launch is approved yet.

OS installation, Windows erasure, router changes, public exposure, purchase and remote administrative access have not been authorized. Hardware-dependent testing stays gated on the relevant setup decisions. Send concise evidence back to the Mac project; do not mark SRS gates passed from screenshots alone.

## Transfer later

Use a user-approved private repository or reviewed artifact to transfer specific revisions. No remote repository exists yet. Source duplication is for a controlled checkout/deployment, not a second independently maintained master copy. Secrets, local reports and runtime data stay scoped to their machine and backup policy.
