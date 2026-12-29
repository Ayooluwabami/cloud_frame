# Windows PowerShell 5.1. Foreground diagnostic only. No elevation or network.
[CmdletBinding()]
param(
 [Parameter(Mandatory)][guid]$HostId,
 [string]$OutputDirectory = (Get-Location).Path,
 [ValidateRange(1,120)][int]$Samples = 12
)
$ErrorActionPreference = 'Stop'
$path = Join-Path $OutputDirectory ('memory-survey-' + [guid]::NewGuid().ToString('D') + '.json')
$rows = New-Object System.Collections.ArrayList
$utf8 = New-Object System.Text.UTF8Encoding($false)
for ($i = 0; $i -lt $Samples; $i++) {
 if ($i -gt 0) { Start-Sleep -Seconds 30 }
 $os = Get-CimInstance Win32_OperatingSystem -Property LastBootUpTime,FreePhysicalMemory
 if ($null -eq $os.FreePhysicalMemory -or $null -eq $os.LastBootUpTime) { throw 'Memory counters unavailable' }
 $utc = [DateTime]::UtcNow
 $mib = [long][math]::Floor($os.FreePhysicalMemory / 1024)
 $uptime = [long][math]::Floor(($utc - $os.LastBootUpTime.ToUniversalTime()).TotalSeconds)
 $stamp = $utc.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",[Globalization.CultureInfo]::InvariantCulture)
 [void]$rows.Add(@($stamp,$mib,$uptime))
 $record = [ordered]@{hostId=$HostId.ToString('D'); rows=$rows}
 $json = ConvertTo-Json -InputObject $record -Depth 4 -Compress
 $temp = $path + '.partial'
 [IO.File]::WriteAllText($temp,$json,$utf8)
 if ($i -eq 0) { [IO.File]::Move($temp,$path) } else { [IO.File]::Replace($temp,$path,$null) }
 Write-Output "$stamp  $mib MiB available"
}
Write-Output $path
