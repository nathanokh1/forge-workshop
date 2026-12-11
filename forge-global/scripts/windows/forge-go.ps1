# forge-go.ps1
# One command: wire Forge into this project, start services, open Forge Hub.

param(
    [switch]$Existing,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

# Always resolve FORGE_DIR from this script (works without profile or ~/.forge)
if (-not $env:FORGE_DIR -or -not (Test-Path (Join-Path $env:FORGE_DIR "forge-global"))) {
    $env:FORGE_DIR = Split-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) -Parent
}

$core = Join-Path $PSScriptRoot "forge-ops-core.ps1"
. $core

$HERE = (Get-Location).Path
$paths = Get-ForgePaths

Write-Host ""
Write-Host "  FORGE" -ForegroundColor Magenta
Write-Host "  Wire - Start - Go" -ForegroundColor DarkGray
Write-Host ""

# 1. Wire project (agents, skills, rules, ops layer)
& (Join-Path $paths.ScriptsWin "forge-init.ps1") @(
    if ($Existing) { "-Existing" }
)

# 2. Project meta + connection checklist
$mode = if ($Existing) { "existing" } else { "new" }
$meta = Write-ForgeProjectMeta -ProjectRoot $HERE -Mode $mode
$conn = Write-ForgeConnections -ProjectRoot $HERE

# 3. Start platform services (RAG + ops server + orchestrator)
& (Join-Path $paths.ScriptsWin "forge-start.ps1") -ProjectRoot $HERE

# 4. First orchestrator poll
Start-ForgeOrchestrator -ProjectRoot $HERE -Once

# 5. Open Hub
if (-not $NoBrowser) {
    Open-ForgeHub -Url $meta.hub_url
}

Write-Host ""
Write-Host "=============================================" -ForegroundColor Green
Write-Host "  Forge is live on this project" -ForegroundColor Green
Write-Host "=============================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Project : $($meta.name)"
Write-Host "  Hub     : $($meta.hub_url)"
Write-Host ""

if (-not $conn.ready) {
    Write-Host "  [ACTION] Open the Hub Setup tab to connect missing keys." -ForegroundColor Yellow
    Write-Host "           Or run: forge-first-run" -ForegroundColor Yellow
    Write-Host ""
}

Write-Host "  Open Cursor in this folder and tell the agent what you're building." -ForegroundColor Cyan
Write-Host ""
