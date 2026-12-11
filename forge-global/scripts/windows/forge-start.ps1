# forge-start.ps1
# Start Forge platform: release check, Layer 0 RAG, Ops Hub server, orchestrator.

param(
    [string]$ProjectRoot = ""
)

$ErrorActionPreference = "Stop"

$core = Join-Path $PSScriptRoot "forge-ops-core.ps1"
if (Test-Path $core) { . $core }

$FORGE_DIR = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
$TASK_NAME = "ForgeAgentMemory"

if (-not $ProjectRoot) {
    $ProjectRoot = Find-ForgeProjectRoot
}

Write-Host "[Forge] starting..." -ForegroundColor Cyan

# --- Newer release? (never updates on its own; forge-update does that) ----------
try { & node (Join-Path $FORGE_DIR "forge-global\bin\forge-release.mjs") check } catch { }

# --- agentmemory :8765 ---------------------------------------------------------
$portInUse = $false
try {
    $conn = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
    $portInUse = ($null -ne $conn)
} catch { $portInUse = $false }

if ($portInUse) {
    Write-Host "[OK] agentmemory on :8765"
} else {
    $task = Get-ScheduledTask -TaskName $TASK_NAME -ErrorAction SilentlyContinue
    if ($task) {
        Start-ScheduledTask -TaskName $TASK_NAME
        Start-Sleep -Seconds 2
        Write-Host "[OK] agentmemory started (Task Scheduler) :8765"
    } else {
        $amCmd = Get-Command memory -ErrorAction SilentlyContinue
        $amBin = if ($amCmd) { $amCmd.Source } else { $null }
        if (-not $amBin) {
            foreach ($c in @(
                (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\Scripts\memory.exe"),
                (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\Scripts\memory.exe"),
                (Join-Path $env:LOCALAPPDATA "Programs\Python\Python311\Scripts\memory.exe")
            )) {
                if (Test-Path $c) { $amBin = $c; break }
            }
        }
        if ($amBin) {
            $logDir = Join-Path $FORGE_DIR "logs"
            New-Item -ItemType Directory -Force -Path $logDir | Out-Null
            Start-Process -FilePath $amBin -ArgumentList @("launch", "--port", "8765") `
                -RedirectStandardOutput (Join-Path $logDir "memory.log") `
                -RedirectStandardError (Join-Path $logDir "memory.error.log") `
                -WindowStyle Hidden -PassThru | Out-Null
            Start-Sleep -Seconds 2
            Write-Host "[OK] agentmemory started (direct) :8765"
        } else {
            Write-Host "[->] agentmemory not found - run forge-machine-setup.ps1" -ForegroundColor Yellow
        }
    }
}

# --- Refresh AGENTS.md / Claude Code files (when in a Forge project) ------------
$agentsGen = Join-Path $FORGE_DIR "forge-global\bin\forge-agents.mjs"
if ($ProjectRoot -and (Test-Path (Join-Path $ProjectRoot "memory\ops")) -and
    (Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path $agentsGen)) {
    & node $agentsGen $ProjectRoot
}

# --- Ops Hub + orchestrator (when in a Forge project) --------------------------
if ($ProjectRoot -and (Test-Path (Join-Path $ProjectRoot "memory\ops"))) {
    try {
        Write-ForgeConnections -ProjectRoot $ProjectRoot | Out-Null
        $ops = Start-ForgeOpsServer -ProjectRoot $ProjectRoot
        Write-Host "[OK] Forge Hub on $($ops.Url)"
        if (Start-ForgeOrchestrator -ProjectRoot $ProjectRoot) {
            Write-Host "[OK] Orchestrator running"
        }
    } catch {
        Write-Host "[->] Ops layer: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "[OK] Forge ready" -ForegroundColor Green
if ($ProjectRoot -and (Test-Path (Join-Path $ProjectRoot "memory\ops\project.json"))) {
    try {
        $pj = Get-Content (Join-Path $ProjectRoot "memory\ops\project.json") -Raw | ConvertFrom-Json
        Write-Host "  Hub: $($pj.hub_url)"
    } catch { }
}
Write-Host "  Open Cursor or Claude Code in your project folder and start building."
