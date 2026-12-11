# forge-linear-link.ps1
# Prepare / report Linear link status for an already-initialized Forge project.
# Creating the Linear project + issues is done by the agent via Linear MCP
# (see rule 42-forge-linear.mdc). This script stubs project.json and prints status.

param(
    [string]$ProjectRoot = (Get-Location).Path
)

$ErrorActionPreference = "Stop"

$ops = Join-Path $ProjectRoot "memory\ops\project.json"
if (-not (Test-Path $ops)) {
    Write-Host "[ERROR] Not a Forge project (missing memory\ops\project.json). Run forge-go first." -ForegroundColor Red
    exit 1
}

$configCandidates = @(
    (Join-Path $env:USERPROFILE ".forge\config.json"),
    (Join-Path $env:FORGE_DIR "config.json")
)
$configPath = $configCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $configPath) {
    Write-Host "[WARN] No ~/.forge/config.json yet - creating from template." -ForegroundColor Yellow
    $forgeGlobal = if ($env:FORGE_DIR) {
        Join-Path $env:FORGE_DIR "forge-global"
    } else {
        Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
    }
    $template = Join-Path $forgeGlobal "templates\config.json"
    $destDir = Join-Path $env:USERPROFILE ".forge"
    New-Item -ItemType Directory -Force -Path $destDir | Out-Null
    Copy-Item $template (Join-Path $destDir "config.json")
    $configPath = Join-Path $destDir "config.json"
}

$config = Get-Content $configPath -Raw | ConvertFrom-Json
$pj = Get-Content $ops -Raw | ConvertFrom-Json

if (-not $pj.PSObject.Properties["linear"]) {
    $linear = [pscustomobject]@{
        projectId    = $null
        projectUrl   = $null
        milestones   = @{}
        lastOpenedAt = $null
    }
    $pj | Add-Member -NotePropertyName linear -NotePropertyValue $linear
}

# UTF8 without BOM (Node JSON.parse rejects BOM from PS 5.1 Set-Content -Encoding UTF8)
$json = ($pj | ConvertTo-Json -Depth 6) + "`n"
[System.IO.File]::WriteAllText((Resolve-Path $ops), $json)

$linked = $false
if ($pj.linear -and $pj.linear.projectUrl) { $linked = $true }

Write-Host ""
Write-Host "[Forge] Linear link status" -ForegroundColor Cyan
Write-Host ("  project:     {0}" -f $pj.name)
Write-Host ("  workspace:   {0}" -f $config.linear.workspace)
Write-Host ("  team:        {0}" -f $config.linear.teamKey)
Write-Host ("  linked:      {0}" -f $(if ($linked) { "yes" } else { "no" }))
if ($linked) {
    Write-Host ("  projectUrl:  {0}" -f $pj.linear.projectUrl)
    Write-Host ""
    Write-Host "Run: forge-open"
} else {
    Write-Host ""
    Write-Host "Next (agent via Linear MCP):" -ForegroundColor Yellow
    Write-Host "  1. Read docs/LINEAR_SEED.md if present (or draft a lean seed)"
    Write-Host ("  2. Create Linear project in team {0}" -f $config.linear.teamKey)
    Write-Host "  3. Write linear.projectId + linear.projectUrl into memory/ops/project.json"
    Write-Host "  4. Run forge-open"
}
Write-Host ""
