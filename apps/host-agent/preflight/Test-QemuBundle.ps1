# Windows PowerShell 5.1. Check an already extracted private tree without executing it.
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
$dir=Get-Item -LiteralPath $Root -Force
if(!$dir.PSIsContainer){throw 'Expected an extracted folder'}
$stack=New-Object 'Collections.Generic.Stack[System.IO.DirectoryInfo]'
$stack.Push($dir)
$files=New-Object 'Collections.Generic.Dictionary[string,string]' ([StringComparer]::Ordinal)
while($stack.Count){
  $current=$stack.Pop()
  if($current.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse point'}
  foreach($item in (Get-ChildItem -LiteralPath $current.FullName -Force)){
    if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse point'}
    if($item.PSIsContainer){$stack.Push($item);continue}
    $rel=$item.FullName.Substring($dir.FullName.TrimEnd('\').Length+1).Replace('\','/')
    $files.Add($rel,(Get-FileHash -Algorithm SHA256 -LiteralPath $item.FullName).Hash.ToLowerInvariant())
  }
}
if($files.Count -ne 642){throw 'Unexpected file count'}
[string[]]$names=@($files.Keys)
[Array]::Sort($names,[StringComparer]::Ordinal)
$lines=foreach($name in $names){$files[$name]+'  '+$name}
$bytes=[Text.Encoding]::UTF8.GetBytes(($lines -join "`n")+"`n")
$sha=[Security.Cryptography.SHA256]::Create()
try{$digest=[BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
if($digest -ne '34bf94489909f13806d9d8a0ff4611d86510468fdbaede0759e75b99b0e11b34'){throw 'Runtime content mismatch'}
[pscustomobject]@{Files=$files.Count;TreeSHA256=$digest;ProvisioningAllowed=$false}
