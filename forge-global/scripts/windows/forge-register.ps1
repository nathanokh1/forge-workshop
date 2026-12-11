# forge-register.ps1
# Registers forge-* commands in your PowerShell profile.
# Run once: powershell -ExecutionPolicy Bypass -File forge-global\scripts\windows\forge-register.ps1

$ErrorActionPreference = "Stop"

$scriptsWin = $PSScriptRoot
$forgeGlobal = Split-Path (Split-Path $scriptsWin -Parent) -Parent
$forgeDir = Split-Path $forgeGlobal -Parent

$profileDir = Split-Path $PROFILE -Parent
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
if (-not (Test-Path $PROFILE)) { New-Item -ItemType File -Path $PROFILE | Out-Null }

$block = @"

# --- Forge (auto-registered) ---
`$env:FORGE_DIR = "$forgeDir"
function forge-go     { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-go.ps1" @args }
function forge-start  { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-start.ps1" @args }
function forge-ops    { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-ops.ps1" @args }
function forge-init   { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-init.ps1" @args }
function forge-update { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-update.ps1" @args }
function forge-first-run { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-first-run.ps1" @args }
function forge-doctor { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-doctor.ps1" @args }
function forge-orchestrator { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-orchestrator.ps1" @args }
function forge-open { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-open.ps1" @args }
function forge-console { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-console.ps1" @args }
function forge-linear-link { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-linear-link.ps1" @args }
. "`$env:FORGE_DIR\forge-global\scripts\windows\forge-shell-hook.ps1"
# -------------------------------
"@

$content = Get-Content $PROFILE -Raw -ErrorAction SilentlyContinue
if ($content -match "Forge \(auto-registered\)") {
    $content = $content -replace '(?s)# --- Forge \(auto-registered\) ---.*?# -------------------------------', $block.Trim()
    Set-Content -Path $PROFILE -Value $content -NoNewline
    Write-Host "[OK] Updated Forge commands in profile" -ForegroundColor Green
} elseif ($content -match "# --- Forge ---") {
    $added = @()
    $ensureFns = @(
        @{ Name = "forge-go";        Line = 'function forge-go     { & "$env:FORGE_DIR\forge-global\scripts\windows\forge-go.ps1" @args }' },
        @{ Name = "forge-ops";       Line = 'function forge-ops    { & "$env:FORGE_DIR\forge-global\scripts\windows\forge-ops.ps1" @args }' },
        @{ Name = "forge-first-run"; Line = 'function forge-first-run { & "$env:FORGE_DIR\forge-global\scripts\windows\forge-first-run.ps1" @args }' },
        @{ Name = "forge-doctor";    Line = 'function forge-doctor { & "$env:FORGE_DIR\forge-global\scripts\windows\forge-doctor.ps1" @args }' },
        @{ Name = "forge-console";   Line = 'function forge-console { & "$env:FORGE_DIR\forge-global\scripts\windows\forge-console.ps1" @args }' }
    )
    $hookNeedle = '. "$env:FORGE_DIR\forge-global\scripts\windows\forge-shell-hook.ps1"'
    $nl = if ($content -and $content.Contains("`r`n")) { "`r`n" } else { "`n" }
    foreach ($fn in $ensureFns) {
        if ($content -notmatch ("(?m)^\s*function\s+" + [regex]::Escape($fn.Name) + "\b")) {
            $insertLine = $fn.Line + $nl
            $idx = $content.IndexOf($hookNeedle)
            if ($idx -ge 0) {
                $content = $content.Insert($idx, $insertLine)
            } else {
                $marker = "# --- Forge ---"
                $mIdx = $content.IndexOf($marker)
                if ($mIdx -ge 0) {
                    $content = $content.Insert($mIdx + $marker.Length + $nl.Length, $insertLine)
                } else {
                    $content = $content + $nl + $insertLine
                }
            }
            $added += $fn.Name
        }
    }
    if ($added.Count -gt 0) {
        Set-Content -Path $PROFILE -Value $content -NoNewline
        Write-Host "[OK] Added $($added -join ', ') to profile" -ForegroundColor Green
    } else {
        Write-Host "[OK] forge-go, forge-ops, forge-first-run, forge-doctor, forge-console already in profile" -ForegroundColor Green
    }
} elseif ($content -match "forge-shell-hook") {
    Write-Host "[INFO] Profile has older Forge block. Add manually or edit profile:" -ForegroundColor Yellow
    Write-Host $block
} else {
    Add-Content -Path $PROFILE -Value $block
    Write-Host "[OK] Added Forge commands to profile" -ForegroundColor Green
}

# Desktop + Start Menu shortcuts for Forge Console (idempotent).
$consolePs1 = Join-Path $scriptsWin "forge-console.ps1"
if (Test-Path -LiteralPath $consolePs1) {
    try {
        & $consolePs1 -InstallShortcut -NoBrowser
    } catch {
        Write-Host "[WARN] Could not create Forge Console shortcuts: $_" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "  FORGE_DIR = $forgeDir"
Write-Host ""
Write-Host "Next: close and reopen PowerShell, then run:" -ForegroundColor Cyan
Write-Host "  cd your-project"
Write-Host "  forge-go"
Write-Host "  forge-console            # or use the Desktop icon"
Write-Host ""
Write-Host "Keys (optional for Hub to show green): forge-first-run  then restart Cursor"
Write-Host ""
