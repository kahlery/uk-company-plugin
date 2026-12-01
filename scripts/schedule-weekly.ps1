# Install / remove / inspect the weekly self-update job on Windows (Task Scheduler). Same interface as schedule-weekly.sh.
#   powershell -ExecutionPolicy Bypass -File scripts\schedule-weekly.ps1 install [weekday 1-7, 1=Mon] [hour 0-23]
#       (default: Monday 08:00)
#   powershell -ExecutionPolicy Bypass -File scripts\schedule-weekly.ps1 uninstall | status | run-now
param([string]$Action = 'status', [int]$Weekday = 1, [int]$Hour = 8)
. (Join-Path $PSScriptRoot 'ukco-tasks.ps1')

$Name = 'ukco-weekly-update'
$LogDir = Join-Path $UkcoHome 'updates\logs'

switch ($Action) {
    'install' {
        if ($Weekday -lt 0 -or $Weekday -gt 7 -or $Hour -lt 0 -or $Hour -gt 23) {
            Write-Output 'weekday must be 1-7 (1=Mon, 7 or 0=Sun) and hour 0-23'; exit 2
        }
        $day = @('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')[$Weekday % 7]
        New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
        $trigger = New-ScheduledTaskTrigger -Weekly -WeeksInterval 1 -DaysOfWeek $day -At ([datetime]::Today.AddHours($Hour))
        Register-UkcoTask -Name $Name -Trigger $trigger -Job 'weekly' -TimeLimit (New-TimeSpan -Hours 3) `
            -Description 'uk-company plugin: weekly UK tax/compliance self-update and email digest'
        Write-Output ('installed: weekly on {0} at {1}:00' -f $day, $Hour)
        Write-Output 'If the PC is asleep or off at that time, the task runs as soon as possible afterwards. It runs only while you are logged on.'
    }
    'uninstall' { Unregister-UkcoTask $Name }
    'status' { Show-UkcoTask $Name $LogDir }
    'run-now' { Invoke-UkcoJob 'weekly' $LogDir }
    default {
        Write-Output 'usage: schedule-weekly.ps1 install [weekday] [hour] | uninstall | status | run-now'; exit 2
    }
}
