# Windows PowerShell 5.1+. Foreground, outbound, measurement only.
[CmdletBinding()]
param(
 [Parameter(Mandatory)][guid]$HostId,
 [ValidatePattern('^[A-Fa-f0-9]{40}$')][string]$Thumbprint,
 [switch]$Preview,
 [switch]$Watch
)
$ErrorActionPreference = 'Stop'
if (!$Preview) {
 if (!$Thumbprint) { throw 'Client certificate thumbprint required' }
 $cert = Get-Item -LiteralPath "Cert:\CurrentUser\My\$Thumbprint"
 if (!$cert.HasPrivateKey) { throw 'Client private key unavailable' }
}
$uri = "https://127.0.0.1:4311/agent/v1/hosts/$HostId/heartbeat"
do {
 $os = Get-CimInstance Win32_OperatingSystem
 $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($os.SystemDrive)'"
 $cpu = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'"
 if ($null -eq $cpu.PercentProcessorTime -or $null -eq $disk.FreeSpace -or $null -eq $os.FreePhysicalMemory) { throw 'Missing Windows measurements' }
 $sample = [ordered]@{
  version = 1
  sampleId = [guid]::NewGuid().ToString()
  observedUtc = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",[Globalization.CultureInfo]::InvariantCulture)
  availableMiB = [math]::Floor($os.FreePhysicalMemory / 1024)
  freeBytes = [long]$disk.FreeSpace
  cpuPercent = [int]$cpu.PercentProcessorTime
  uptimeSeconds = [math]::Floor(((Get-Date) - $os.LastBootUpTime).TotalSeconds)
 } | ConvertTo-Json -Compress
 if ($Preview) { $sample; break }
 $response = Invoke-RestMethod -Method Post -Uri $uri -Certificate $cert -Body $sample -ContentType 'application/json' -MaximumRedirection 0 -TimeoutSec 10
 if ($response.accepted -isnot [bool] -or !$response.accepted) { throw 'Telemetry rejected' }
 Write-Output 'Measurement acknowledged'
 if ($Watch) { Start-Sleep -Seconds 30 }
} while ($Watch)
