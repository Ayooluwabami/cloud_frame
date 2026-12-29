# Windows PowerShell 5.1. Standard user. One offline preview. No connection.
[CmdletBinding()]
param(
 [Parameter(Mandatory)][guid]$HostId,
 [string]$OutputDirectory = (Get-Location).Path
)
$ErrorActionPreference = 'Stop'
$agent = Join-Path $PSScriptRoot 'CloudFrame-Agent.ps1'
if ((Get-FileHash -LiteralPath $agent -Algorithm SHA256).Hash -ne '754642ccdd10fb4351e25c00da0c38cb46eaac6a5e8f2a2e72b73a9976ac6415') {
 throw 'Agent differs from reviewed build. Verify the source before exporting.'
}
$sample = (& $agent -HostId $HostId -Preview) | ConvertFrom-Json
if ($sample.version -ne 1 -or !([guid]$sample.sampleId)) { throw 'Unexpected preview' }
$packet = [ordered]@{kind='cloud-frame.preview.v1';hostId=$HostId.ToString('D');sample=$sample}
$bytes = [Text.Encoding]::UTF8.GetBytes(($packet | ConvertTo-Json -Compress -Depth 4))
if ($bytes.Length -gt 8192) { throw 'Preview too large' }
$path = Join-Path $OutputDirectory ('preview-' + ([guid]$sample.sampleId).ToString('D') + '.json')
$stream = [IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
Write-Output $path
