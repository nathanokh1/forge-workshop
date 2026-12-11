# forge-service-install.ps1
# Installs mcp-memory-service (memory binary) as a Windows Task Scheduler task.
# Starts automatically at login. Restarts on crash (3 retries, 1-min interval).
# Run once: & "$env:FORGE_DIR\forge-global\scripts\windows\forge-service-install.ps1"
#
# Requires: python -m pip install mcp-memory-service

$ErrorActionPreference = "Stop"

$FORGE_DIR = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
$LOG_DIR   = Join-Path $FORGE_DIR "logs"
$TASK_NAME = "ForgeAgentMemory"

New-Item -ItemType Directory -Force -Path $LOG_DIR | Out-Null

# --- Find memory binary (mcp-memory-service) ---------------------------------
function Find-MemoryBinary {
    $amCmd = Get-Command memory -ErrorAction SilentlyContinue
    if ($amCmd) { return $amCmd.Source }

    $candidates = @(
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\Scripts\memory.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\Scripts\memory.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python311\Scripts\memory.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python310\Scripts\memory.exe"),
        (Join-Path $env:APPDATA     "Python\Python313\Scripts\memory.exe"),
        (Join-Path $env:APPDATA     "Python\Python312\Scripts\memory.exe"),
        (Join-Path $env:APPDATA     "Python\Python311\Scripts\memory.exe"),
        (Join-Path $env:USERPROFILE ".local\bin\memory.exe")
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    return $null
}

# Refresh PATH so a just-installed Scripts\memory.exe is visible
$machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
$userPath    = [System.Environment]::GetEnvironmentVariable("Path", "User")
if ($machinePath -and $userPath) {
    $env:Path = "$machinePath;$userPath"
} elseif ($userPath) {
    $env:Path = $userPath
} elseif ($machinePath) {
    $env:Path = $machinePath
}

$AM_BIN = Find-MemoryBinary

if (-not $AM_BIN -or -not (Test-Path $AM_BIN)) {
    Write-Host "[ERROR] memory binary not found." -ForegroundColor Red
    Write-Host "  Fix: python -m pip install mcp-memory-service"
    Write-Host "  Then: Get-Command memory"
    exit 1
}

Write-Host "[->] Installing Layer 0 (mcp-memory-service) as Task Scheduler task..."
Write-Host "  Binary: $AM_BIN"
Write-Host "  Task:   $TASK_NAME"

try {
    # --- Write launcher script -----------------------------------------------
    $wrapperScript = Join-Path $LOG_DIR "start-agentmemory.ps1"
    Set-Content -Path $wrapperScript -Value @"
`$LogFile = "$LOG_DIR\agentmemory.log"
`$ErrFile = "$LOG_DIR\agentmemory.error.log"
Start-Transcript -Path `$LogFile -Append
try {
    & "$AM_BIN" launch --port 8765
} catch {
    `$_ | Out-File `$ErrFile -Append
}
Stop-Transcript
"@

    # --- Remove existing task (idempotent re-run) ----------------------------
    $existingTask = Get-ScheduledTask -TaskName $TASK_NAME -ErrorAction SilentlyContinue
    if ($existingTask) {
        Write-Host "  Existing task found; re-registering..."
        Unregister-ScheduledTask -TaskName $TASK_NAME -Confirm:$false
    }

    # --- Register new task ---------------------------------------------------
    $action   = New-ScheduledTaskAction `
        -Execute  "powershell.exe" `
        -Argument "-WindowStyle Hidden -NonInteractive -ExecutionPolicy Bypass -File `"$wrapperScript`""

    $trigger  = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME

    $settings = New-ScheduledTaskSettingsSet `
        -ExecutionTimeLimit (New-TimeSpan -Hours 0) `
        -RestartCount 3 `
        -RestartInterval (New-TimeSpan -Minutes 1) `
        -MultipleInstances IgnoreNew

    Register-ScheduledTask `
        -TaskName   $TASK_NAME `
        -Action     $action `
        -Trigger    $trigger `
        -Settings   $settings `
        -RunLevel   Limited `
        -Description "Forge Layer 0 - mcp-memory-service RAG server on :8765" | Out-Null

    $task = Get-ScheduledTask -TaskName $TASK_NAME -ErrorAction SilentlyContinue
    if (-not $task) {
        Write-Host "[ERROR] Scheduled task '$TASK_NAME' was not registered." -ForegroundColor Red
        Write-Host "  Fix: re-run this script as the same Windows user."
        exit 1
    }

    # --- Start it now --------------------------------------------------------
    Start-ScheduledTask -TaskName $TASK_NAME

    Write-Host "[OK] Layer 0 service installed and started" -ForegroundColor Green
    Write-Host "  Task state: $($task.State)"
    Write-Host "  Starts automatically at login"
    Write-Host "  Logs: $LOG_DIR\agentmemory.log"
    Write-Host ""
    Write-Host "  Check status:  Get-ScheduledTask -TaskName '$TASK_NAME'"
    Write-Host "  Stop:          Stop-ScheduledTask -TaskName '$TASK_NAME'"
    Write-Host "  Restart:       Stop-ScheduledTask -TaskName '$TASK_NAME'; Start-ScheduledTask -TaskName '$TASK_NAME'"
    Write-Host "  Remove:        Unregister-ScheduledTask -TaskName '$TASK_NAME' -Confirm:`$false"
    exit 0
} catch {
    Write-Host "[ERROR] Service install failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "  Fix: & `"$PSCommandPath`""
    exit 1
}
