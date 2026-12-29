# Cloud Frame standard-user host exchange

## Working path

The Dell foreground helper runs one preview. It checks the reviewed agent hash, writes a new UTF-8 JSON file and exits. It needs no Cloud Frame account token or inbound access. The operator transfers the file through an existing approved channel. The Mac operator reviews its contents and explicitly imports it into the loopback console. The Dell never receives a command or a workload. No directly connected machines, external drive, administrator privileges or persistent process are required for this exercise.

1. On Windows use PowerShell 5.1 from the agent directory with an existing output directory.

       .\Export-CloudFramePreview.ps1 -HostId HOST_UUID -OutputDirectory C:\CloudFrame-Host\preflight
       Get-FileHash -Algorithm SHA256 -LiteralPath PATH_TO_PACKET

2. On the Mac open Monitoring, locate the registered host, choose Import preview, inspect the measurements and confirm. Alternatively, with the local simulation API running, use the checksum-aware command below. Use the original bytes without reformatting.

       npm run host:import-preview -- HOST_UUID PATH_TO_PACKET EXPECTED_SHA256
       npm run host:offline-status -- HOST_UUID

3. Compare time, memory and CPU in Monitoring. The difference between snapshots is descriptive. Record timestamps and avoid comparing snapshots as though they were continuous observations. Check the current 3 GiB trial threshold separately from the independent recovery plan.

## Boundaries

A digest detects byte changes against a supplied value. A digest supplied with the file cannot prove the origin. Treat every packet as unauthenticated. Transfer only version, sample ID, host ID, UTC observation, CPU percentage, available memory, free disk and uptime. No user paths, IPs, credentials, agent instructions or keys belong in packets. The console uses a pre-existing operator session. The local CLI reads the configured operator credential only on the Mac and refuses redirects.

PreviewTransport supplies data to receivePreview. The control plane authorizes the operator, validates shape and host ID and writes the measurement, audit event and retry result in a single transaction. A duplicate cannot refresh lastSeen or create another measurement. These events never become authenticated heartbeats or scheduling inputs. The normal status endpoint remains separate from the receiver. The operator API is loopback-only. Do not expose it to the LAN or use a personal SSH account.

## Later live transport, design only

A future option is an outbound, user-initiated Dell session to a dedicated Mac user process on a high port over a separately approved private path. Keep the console and database local. A direct private address would require a new server identity and approved network exposure because the current server profile only permits loopback. Retaining the loopback profile instead requires a separately reviewed transport carrying TLS unchanged. Either design must enforce per-host credentials, revocation, fresh clock evidence, replay checks and explicit admission. A process under a personal user has that user's filesystem privileges. Review isolation and firewall requirements before changing the current mode. No live transport is enabled by this exchange.

## Standard-user memory survey

Use the Windows available-memory counter in MiB. Record canonical UTC and uptime in whole seconds with each reading. Keep sanitized evidence in the Mac host directory under .local/pairing/HOST_UUID/memory-survey.json as an object with hostId and rows. Each row is [UTC, availableMiB, uptimeSeconds], oldest first, at most 120 readings. This file is diagnostic evidence and must never be used to update authenticated measurements.

A 3 GiB observation requires at least 3072 MiB. The dashboard counts consecutive time above that mark using the shorter of elapsed UTC and uptime. A gap over 45 seconds, a new boot, an inconsistent clock or a dip below the target resets the interval. Collect at least five minutes with readings every 30 seconds. The dashboard shows the timestamp of the last reading. The survey does not establish live capacity or permit dispatch.

For a repeatable local check, run the foreground helper in a standard Windows PowerShell 5.1 session from an existing writable directory. It samples 12 times by default and does not close apps or adjust the computer.

    .\Measure-AvailableMemory.ps1 -HostId HOST_UUID

Transfer the resulting JSON through the approved offline channel. On the Mac run the following, then open Monitoring → Review readiness.

    npm run host:memory -- HOST_UUID PATH_TO_SURVEY

This replaces only the latest local survey after checking the host and chronology. Keep the original file for comparison. The counters are historical and unauthenticated.

### Comparing a restart

Capture the last baseline before restarting. After reconnecting, verify the Windows boot timestamp independently. Include the baseline followed by the new observations in chronological order in a single survey. The console compares the last reading before an uptime drop to the newest reading only if the inferred new boot is later than that baseline. An uptime reset clears the five-minute counter. The comparison reflects changes between readings, not a guarantee that restarting freed a particular amount of memory. Never infer a restart from a disconnected session alone.

### Comparing idle app cleanup

Record available physical memory before closing idle apps normally. Include that reading and the later readings in one survey. Supply the exact UTC timestamp from the baseline row on first import.

    npm run host:memory -- HOST_UUID PATH_TO_SURVEY BASELINE_UTC

The CLI reports the latest change in MiB, the range after the baseline and how many readings fell below 3072 MiB. A negative change means less memory was available. Background activity can also affect the result. The comparison requires increasing uptime consistent with elapsed UTC within two seconds of the baseline. Gaps over 45 seconds still interrupt the stability check. Keep Codex, ChatGPT, sync, security and system processes running.
