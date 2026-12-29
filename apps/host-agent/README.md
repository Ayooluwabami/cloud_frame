# Cloud Frame Windows telemetry preview

This foreground agent reads Windows counters and reports one measurement. It has no command handler, persistent service, inbound listener or workload permissions. The preview needs neither a network connection nor administrator rights.

## Offline Windows check

Copy only CloudFrame-Agent.ps1 and this guide to C:\CloudFrame-Host\agent after reviewing them. Compare Get-FileHash with the SHA-256 from the Mac. Use your registry UUID from Monitoring.

    .\CloudFrame-Agent.ps1 -HostId <UUID> -Preview

Replace <UUID> before running. Expect a version 1 JSON object with a random sample ID, UTC timestamp, available MiB, system volume free bytes, CPU percent and uptime seconds. Preview exits without sending anything. Respect Windows execution policy. Report errors without sharing private keys or account credentials.

## Offline release

The Mac host CLI blocks pairing and listener activation. Only use preview. See the [offline review](../../docs/OFFLINE_PAIRING.md) before considering any future test.

## Verifying an approved update

Use the SHA-256 of the Mac source, preserving LF line endings. Confirm the installed version before replacing anything. Stage the update alongside the target, check the staged digest and parse it with Windows PowerShell 5.1. Preserve the original in a unique verified rollback copy and retain permissions. After replacement recheck the digest, permissions and syntax. Restore the verified original if verification fails.

Test the installed acknowledgement condition in isolation. Only JSON Boolean true may pass. Reject false, the string "true", number 1, null and an absent property. Run a single standard-user preview and validate its version, identifier, UTC timestamp and numeric fields locally. Never send the sample for this check.

The Mac readiness report records the time of this offline review. A differing source hash invalidates the displayed verification. A verified rollback copy covers the agent file only. The independent machine backup remains a separate requirement.
