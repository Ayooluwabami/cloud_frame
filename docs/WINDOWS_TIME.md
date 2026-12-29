# Windows Time after standby

Use this procedure when an offline clock comparison looks good but Windows reports missing or stale time data. The clock display measures approximate skew. Windows Time reports whether its service obtained usable data. Record both independently.

## Observe before intervening

1. Record UTC and local time zone. Read the verbose status and peer countdown. Leave settings and the clock unchanged.
2. Compare recent power, network and Windows Time events. Look for DNS errors during network recovery. Record timestamps in UTC. A coincident DNS error is evidence of a failed lookup at that moment, not proof of a persistent network fault.
3. After Wi-Fi reconnects, observe whether a fresh successful sync appears without a manual request. Record the service error, leap indicator, stratum and active source again. Treat a nonzero error or leap 3 as unhealthy even if the clock looks accurate.
4. For an uninterrupted poll test, record the latest successful sync and the peer countdown. Recheck after the countdown expires. Confirm that the successful sync timestamp advanced without standby, user resync or a configuration refresh. If sleep intervenes, classify that interval as a wake test. Do not alter power policy to make a test pass.

Read-only commands in Windows PowerShell:

~~~powershell
[DateTime]::UtcNow.ToString('o')
Get-TimeZone
w32tm /query /status /verbose
w32tm /query /peers /verbose
w32tm /query /configuration
Get-WinEvent -FilterHashtable @{LogName='System'; StartTime=(Get-Date).AddHours(-2); ProviderName=@('Microsoft-Windows-Time-Service','Microsoft-Windows-Kernel-Power')} -ErrorAction SilentlyContinue |
  Select-Object @{Name='UTC';Expression={$_.TimeCreated.ToUniversalTime().ToString('o')}},ProviderName,Id
~~~

## Review on the Mac

Open Monitoring and select Review readiness. Evidence expires after five minutes. Multiple successful observations of a single exchange count once. The report does not distinguish an automatic exchange from a forced one. Preserve the test context separately. Record sanitized observations following the [API guide](design/API.md#windows-time-evidence).

If synchronization still fails after connectivity recovers, examine policy ownership and the saved original configuration before proposing another change. Do not stack manual retries. Leave firewall, peer list, sleep settings, credentials, pairing and workload admission unchanged during diagnosis. Any future rollback must restore the saved prior peer and verify its effective value and sync result.

Reference: [Microsoft Windows Time tools and settings](https://learn.microsoft.com/en-us/windows-server/networking/windows-time-service/windows-time-service-tools-and-settings).
