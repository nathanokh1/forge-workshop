# forge-ops.ps1 — start Forge Hub local server and open in browser

param(
    [string]$ProjectRoot = (Get-Location).Path
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "forge-ops-core.ps1")

if (-not (Test-Path (Join-Path $ProjectRoot "memory\ops\hub.html"))) {
    Write-Host "[ERROR] Not a Forge project. Run forge-go first." -ForegroundColor Red
    exit 1
}

Write-ForgeConnections -ProjectRoot $ProjectRoot | Out-Null
$ops = Start-ForgeOpsServer -ProjectRoot $ProjectRoot
Open-ForgeHub -Url $ops.Url.Replace("hub.html", "hub.html")
Write-Host "[OK] $($ops.Url)"
