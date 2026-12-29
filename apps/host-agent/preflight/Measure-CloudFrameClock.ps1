# Offline manual comparison only. Nothing is transmitted or set.
$ErrorActionPreference = 'Stop'
& w32tm.exe /query /status
if ($LASTEXITCODE -ne 0) { throw 'Windows Time status unavailable' }
Write-Host 'Stop if the clock is unsynchronized. Start the Mac interval before pressing Enter here.'
[void](Read-Host 'Press Enter once to capture Windows UTC')
$stamp = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",[Globalization.CultureInfo]::InvariantCulture)
Write-Host 'Close the Mac interval now. Then enter this timestamp on the Mac.'
Write-Output $stamp
