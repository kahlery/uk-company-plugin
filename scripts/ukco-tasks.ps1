# Shared helpers for schedule-weekly.ps1 / schedule-mailwatch.ps1 (Windows Task Scheduler). Dot-sourced; not run directly.
# Tasks are registered for the current user, "run only when the user is logged on" (no stored password, no admin),
# with StartWhenAvailable so a run missed while the PC was asleep or off starts as soon as possible afterwards.
$ErrorActionPreference = 'Stop'
$PluginDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Runner = Join-Path $PSScriptRoot 'run-job.py'
$UkcoHome = if ($env:UKCO_HOME) { $env:UKCO_HOME.TrimEnd('\', '/') } else { Join-Path $env:USERPROFILE '.ukco' }

# Returns @{ Exe = python.exe; Windowless = pythonw.exe (no console window flashing every hour) or python.exe }.
# Tries the py launcher, python and python3; the Microsoft Store "python"/"python3" alias stubs fail the probe.
function Find-UkcoPython {
    foreach ($spec in @('py -3', 'python', 'python3')) {
        $parts = $spec -split ' '
        $cmd = Get-Command $parts[0] -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $cmd) { continue }
        $extra = @($parts | Select-Object -Skip 1)
        try {
            $exe = & $cmd.Source @extra -c 'import sys; assert sys.version_info >= (3, 9); print(sys.executable)' 2>$null
        } catch { continue }
        if ($LASTEXITCODE -ne 0 -or -not $exe) { continue }
        $exe = ([string]($exe | Select-Object -Last 1)).Trim()
        if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { continue }
        $w = Join-Path (Split-Path -Parent $exe) 'pythonw.exe'
        if (-not (Test-Path -LiteralPath $w -PathType Leaf)) { $w = $exe }
        return @{ Exe = $exe; Windowless = $w }
    }
    throw 'Python 3.9+ not found (tried: py -3, python, python3). Install it from python.org and try again.'
}

function Register-UkcoTask {
    param([string]$Name, $Trigger, [string]$Job, [TimeSpan]$TimeLimit, [string]$Description)
    $py = Find-UkcoPython
    $arg = '"{0}" {1} --ukco-home "{2}"' -f $Runner, $Job, $UkcoHome
    $action = New-ScheduledTaskAction -Execute $py.Windowless -Argument $arg -WorkingDirectory $PluginDir
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -MultipleInstances IgnoreNew -ExecutionTimeLimit $TimeLimit
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $Name -TaskPath '\' -Action $action -Trigger $Trigger -Settings $settings `
        -Principal $principal -Description $Description -Force | Out-Null
    Write-Output ('task "{0}" runs: {1} {2}' -f $Name, $py.Windowless, $arg)
}

function Unregister-UkcoTask([string]$Name) {
    if (Get-ScheduledTask -TaskName $Name -TaskPath '\' -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $Name -TaskPath '\' -Confirm:$false
        Write-Output "removed $Name"
    } else {
        Write-Output "$Name was not installed"
    }
}

function Show-UkcoTask([string]$Name, [string]$LogDir) {
    $t = Get-ScheduledTask -TaskName $Name -TaskPath '\' -ErrorAction SilentlyContinue
    if ($t) {
        $i = $t | Get-ScheduledTaskInfo
        Write-Output ('state = {0}' -f $t.State)
        Write-Output ('last run = {0}, last exit = 0x{1:X}' -f $i.LastRunTime, $i.LastTaskResult)
        Write-Output ('next run = {0}' -f $i.NextRunTime)
    } else {
        Write-Output 'not installed'
    }
    if (Test-Path -LiteralPath $LogDir) {
        Get-ChildItem -LiteralPath $LogDir -Filter '*.log' | Sort-Object LastWriteTime -Descending |
            Select-Object -First 3 | ForEach-Object { $_.FullName }
    }
}

function Invoke-UkcoJob([string]$Job, [string]$LogDir) {
    $py = Find-UkcoPython
    & $py.Exe $Runner $Job --ukco-home $UkcoHome
    Write-Output "exit $LASTEXITCODE; logs in $LogDir"
}
