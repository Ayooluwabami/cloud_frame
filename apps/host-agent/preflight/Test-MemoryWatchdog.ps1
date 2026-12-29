# Windows PowerShell 5.1. Synthetic decisions only. No VM or host access.
param([ValidateSet('Normal','Critical','Pressure','Gap','Unhealthy','Commit','Clock','Timeout')][string]$Scenario='Normal')
$ErrorActionPreference='Stop'
$pressureStart=-1
$last=0
$reason='Monitoring lost'
for($t=5;$t -le 300;$t+=5){
  $ram=2032
  $commit=55
  $uptime=500+$t
  $healthy=$true
  if($Scenario -eq 'Gap' -and $t -eq 10){continue}
  if($Scenario -eq 'Critical'){$ram=1535}
  if($Scenario -eq 'Pressure'){$ram=1700}
  if($Scenario -eq 'Unhealthy'){$healthy=$false}
  if($Scenario -eq 'Commit'){$commit=90}
  if($Scenario -eq 'Clock'){$uptime-=10}
  if(!$healthy -or ($t-$last) -gt 6 -or [Math]::Abs($uptime-500-$t) -gt 2){break}
  if($ram -lt 1536 -or $commit -ge 90){$reason='Critical';break}
  if($ram -lt 1792 -or $commit -ge 85){
    if($pressureStart -lt 0){$pressureStart=$t}
    if(($t-$pressureStart) -ge 15){$reason='Pressure';break}
  }else{$pressureStart=-1}
  if($t -ge 300){$reason='Time limit';break}
  $last=$t
}
$confirmationSeconds=12
if($Scenario -eq 'Timeout'){$confirmationSeconds=61}
[pscustomobject]@{Scenario=$Scenario;Seconds=$t;Reason=$reason;SimulatedOff=($confirmationSeconds -le 60);Dispatch=$false;Retry=$false}
