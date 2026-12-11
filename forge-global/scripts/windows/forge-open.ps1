# forge-open.ps1 — open Linear project page + Forge Hub for this project
param(
    [switch]$Force,
    [switch]$FromHook
)

$ErrorActionPreference = "Stop"

$scriptsWin = $PSScriptRoot
$forgeGlobal = Split-Path (Split-Path $scriptsWin -Parent) -Parent
if (-not $env:FORGE_DIR) {
    $env:FORGE_DIR = Split-Path $forgeGlobal -Parent
}

$openJs = Join-Path $forgeGlobal "bin\forge-open.mjs"
if (-not (Test-Path $openJs)) {
    Write-Host "[ERROR] forge-open.mjs not found at $openJs" -ForegroundColor Red
    exit 1
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "[ERROR] Node.js required for forge-open" -ForegroundColor Red
    exit 1
}

$argsList = @($openJs)
if ($Force) { $argsList += "--force" }
if ($FromHook) { $argsList += "--from-hook" }

& $node.Source @argsList
exit $LASTEXITCODE
