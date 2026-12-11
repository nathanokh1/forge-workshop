# forge-orchestrator.ps1
# Poll project state, evaluate handoff rules, update memory/ops.

param(
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$Once
)

$ErrorActionPreference = "Stop"

$FORGE_DIR = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
$FORGE_GLOBAL = Join-Path $FORGE_DIR "forge-global"

$candidates = @(
    (Join-Path $FORGE_GLOBAL "orchestrator\index.js"),
    (Join-Path $FORGE_DIR "orchestrator\index.js"),
    (Join-Path (Split-Path $PSScriptRoot -Parent | Split-Path -Parent) "orchestrator\index.js")
)

$indexJs = $null
foreach ($c in $candidates) {
    if (Test-Path $c) { $indexJs = $c; break }
}

if (-not $indexJs) {
    Write-Host "[ERROR] forge-orchestrator not found. Update ~/.forge from GitHub." -ForegroundColor Red
    exit 1
}

$orchDir = Split-Path $indexJs -Parent

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Host "[ERROR] Node.js required." -ForegroundColor Red
    exit 1
}

$argsList = @($indexJs, "--project", $ProjectRoot)
if ($Once) { $argsList += "--once" }

Push-Location $orchDir
try {
    & $nodeCmd.Source @argsList
} finally {
    Pop-Location
}
