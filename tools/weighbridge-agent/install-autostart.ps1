# Makes the agent start with Windows, without anyone signing in. Run once, in an administrator PowerShell:
#   powershell -ExecutionPolicy Bypass -File install-autostart.ps1
# Remove it again:
#   powershell -ExecutionPolicy Bypass -File install-autostart.ps1 -Remove
param([switch]$Remove, [string]$Name = 'Claritas weighbridge agent')

if ($Remove) {
  Unregister-ScheduledTask -TaskName $Name -Confirm:$false
  return
}
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Test-Path (Join-Path $here 'agent-args.txt'))) {
  Write-Error 'Write the agent options on one line in agent-args.txt first, for example: --serial COM3 --baud 9600 --server https://wms.example --key-file key.txt --ca-file server.crt'
  return
}
$action = New-ScheduledTaskAction -Execute (Join-Path $here 'run-agent.cmd') -WorkingDirectory $here
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $Name -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName $Name
Write-Output "Installed and started. The log is agent.log in $here"
