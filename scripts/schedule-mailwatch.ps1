# Install / remove / inspect the hourly mail-watch job on Windows (Task Scheduler). Same interface as schedule-mailwatch.sh.
#   powershell -ExecutionPolicy Bypass -File scripts\schedule-mailwatch.ps1 install [interval-seconds]  (default 3600 = hourly)
#   powershell -ExecutionPolicy Bypass -File scripts\schedule-mailwatch.ps1 uninstall | status | run-now
param([string]$Action = 'status', [int]$Interval = 3600)
. (Join-Path $PSScriptRoot 'ukco-tasks.ps1')

$Name = 'ukco-mailwatch'
$LogDir = Join-Path $UkcoHome 'mailwatch\logs'

switch ($Action) {
    'install' {
        if ($Interval -lt 60 -or $Interval -gt 86400) { Write-Output 'interval must be 60-86400 seconds'; exit 2 }
        New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
        # A daily trigger at 00:00 repeating every $Interval for one day: the form that works on every Windows
        # version (a -Once trigger with an indefinite repetition is rejected or capped on some of them).
        $trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today)
        $trigger.Repetition = (New-ScheduledTaskTrigger -Once -At ([datetime]::Today) `
                -RepetitionInterval (New-TimeSpan -Seconds $Interval) -RepetitionDuration (New-TimeSpan -Days 1)).Repetition
        Register-UkcoTask -Name $Name -Trigger $trigger -Job 'mailwatch' -TimeLimit (New-TimeSpan -Hours 2) `
            -Description 'uk-company plugin: hourly read-only company mail-watch'
        Write-Output "installed: every $Interval s"
        Write-Output 'If the PC is asleep or off, a missed run starts as soon as possible afterwards. It runs only while you are logged on.'
    }
    'uninstall' { Unregister-UkcoTask $Name }
    'status' {
        Show-UkcoTask $Name $LogDir
        try {
            $py = Find-UkcoPython
            & $py.Exe (Join-Path $PSScriptRoot 'ukco.py') mailwatch state 2>$null |
                Select-String -Pattern 'last_checked_at|seen_count|knowledge_dir' | ForEach-Object { $_.Line }
        } catch { }
    }
    'run-now' { Invoke-UkcoJob 'mailwatch' $LogDir }
    default {
        Write-Output 'usage: schedule-mailwatch.ps1 install [interval-seconds] | uninstall | status | run-now'; exit 2
    }
}
