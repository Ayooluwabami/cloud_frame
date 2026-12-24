# Cloud Frame — M0-A discovery

Prepared 23 December 2026. Status: **ready to collect evidence; not completed**.

## Initial direction

Plan around **one existing Windows laptop**, labelled Laptop A, and a **separate external backup drive** whose type/capacity will be chosen after inventory. Laptop B is currently unavailable and is not a prerequisite for this phase. This is a planning direction; no hardware purchase or operating-system change has been approved or performed.

The laptop is the candidate compute host. The external drive is a candidate backup destination, not a second compute node or automatic failover. Live workloads should not depend on their only backup copy. Initial capacity, backup feasibility and network isolation remain unverified. Multi-node expansion remains M6.

## Run the inventory on Laptop A

1. Copy `Collect-CloudFrameInventory.ps1` into a new writable folder on the Windows laptop, such as a `CloudFrame-M0` folder on your Desktop. Save it as `.ps1`, not `.ps1.txt`.
2. Open that folder in File Explorer, type `powershell` into its address bar and press Enter. A regular, non-administrator PowerShell window is sufficient to attempt collection.
3. Run:

   ```powershell
   .\Collect-CloudFrameInventory.ps1 -LaptopLabel A
   ```

4. The script prints the path to a new `CloudFrame-Laptop-A-...json` file in the same folder. Open it in Notepad and review it, then attach that JSON file in this chat.
5. If PowerShell blocks the script or collection fails, send the error message with personal paths removed. Do not change the machine's execution policy just to run this collector. Missing sections are recorded as unknown; do not treat them as failed hardware.

The script reads manufacturer/model, CPU, reported virtualization capabilities, RAM, storage capacity/free space, Windows version, physical network-adapter information and basic battery status. It writes only its new report. It does not request elevation, scan your files, collect serial numbers, account names, computer name, MAC/IP addresses, Windows keys or Wi-Fi credentials. It makes no network requests and performs no configuration changes or stress tests. Device model strings and drive letters remain in the report, so review it before sharing.

This collector was statically reviewed on macOS. Windows PowerShell is unavailable in the authoring environment, so Windows execution has **not** been tested. It targets built-in CIM inventory on Windows PowerShell 5.1 or later; provider availability and reported fields vary.

## What we will decide from the results

- Whether Laptop A is a plausible host candidate and what still requires validation.
- Whether Windows reports hardware virtualization and whether a Windows hypervisor is already active. This is not proof that the selected Linux/hypervisor combination will work.
- The internal disk, available space, RAM and network-adapter constraints.
- What data needs protecting before any OS work and what external backup capacity is appropriate.
- Which questions belong to M0-B: actual guest boot, sustained capacity, disk health, power/cooling, network isolation and restore testing.

Complete the manual fields in [Discovery worksheet](Discovery_Worksheet.md). A hardware report alone cannot validate router isolation, battery condition, ownership or backup recoverability.

## External drive decision

Choose a drive after identifying the protected data and available ports. An external HDD can serve as a lower-cost backup target where price per capacity matters; an SSD may be preferable where portability, physical handling or restore speed matters. No product, current price or capacity is selected here.

Estimate required usable backup space from a full protected-data copy, expected retained changes, the chosen number of recovery points and headroom. Compression and deduplication savings are unknown until measured. Do not use an arbitrary multiple of the laptop's total disk size as a final capacity decision.

Keep the backup destination separate from the host's internal disk. A permanently attached drive can share failure or accidental-deletion risks; define a verified backup rotation/disconnection procedure appropriate to the eventual schedule. A second copy away from the host is a future improvement, not a capability one attached drive provides. Before invited beta, demonstrate restoration and document the recovery limitations.

## Files

- `Collect-CloudFrameInventory.ps1`: local Windows collector.
- `Discovery_Worksheet.md`: actual evidence and unanswered manual questions.
- `M0_Workboard.csv`: scoped work items and honest current status.
- `ADR-001_Single_Host_Starting_Direction.md`: proposed initial topology and validation triggers.
- `VALIDATION.md`: authoring checks and limits.

The v0.3 pack remains unchanged. Its references to assessing both laptops are historical planning scope; this M0 working record narrows current discovery to the available Laptop A. No requirement for safe workload isolation, backup/restore or release readiness is waived.
