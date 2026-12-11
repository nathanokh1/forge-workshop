# forge-machine-setup.ps1
# Run ONCE on a new Windows machine. Installs Forge globally and wires everything in.
#
# One-command install (PowerShell, no admin required):
#   irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-machine-setup.ps1 | iex
#
# Needs Git, Python 3 and Node.js. If any are missing it offers to install them
# with winget (built into Windows 10 and 11), after one yes.
#
# Idempotent: safe to re-run. Prints a step summary. Exits non-zero if a required step failed.

# Continue past cmdlet errors so a failed step still reaches the summary.
# Native commands (git, pip, npm) are checked via $LASTEXITCODE, not this preference.
$ErrorActionPreference = "Continue"

$FORGE_DIR  = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
$FORGE_REPO = "https://github.com/nathanokh1/forge-workshop.git"
$LOG_DIR    = Join-Path $FORGE_DIR "logs"
$TASK_NAME  = "ForgeAgentMemory"
$TOTAL_STEPS = 7

# Step results: Name, Status (OK|FAIL|SKIPPED), Detail
$script:StepResults = @()
$script:FailedRequired = $false

function Write-StepHeader {
    param([int]$Num, [string]$Title)
    Write-Host ""
    Write-Host "[$Num/$TOTAL_STEPS] $Title" -ForegroundColor Cyan
}

function Set-StepResult {
    param(
        [string]$Name,
        [ValidateSet("OK", "FAIL", "SKIPPED")]
        [string]$Status,
        [string]$Detail = "",
        [switch]$Required
    )
    $script:StepResults += [pscustomobject]@{
        Name   = $Name
        Status = $Status
        Detail = $Detail
    }
    if ($Status -eq "OK") {
        Write-Host "[OK] $Name$(if ($Detail) { ": $Detail" })" -ForegroundColor Green
    } elseif ($Status -eq "SKIPPED") {
        Write-Host "[SKIPPED] $Name$(if ($Detail) { ": $Detail" })" -ForegroundColor Yellow
    } else {
        Write-Host "[FAIL] $Name$(if ($Detail) { ": $Detail" })" -ForegroundColor Red
        if ($Required) { $script:FailedRequired = $true }
    }
}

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

function Test-PortListening {
    param([int]$Port)
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($null -ne $conn) { return $true }
    } catch { }
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(500, $false)
        if ($ok -and $client.Connected) {
            $client.Close()
            return $true
        }
        $client.Close()
    } catch { }
    return $false
}

function Wait-PortListening {
    param(
        [int]$Port = 8765,
        [int]$TimeoutSec = 120
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    Write-Host "  Waiting for :$Port (up to ${TimeoutSec}s)" -NoNewline
    while ((Get-Date) -lt $deadline) {
        if (Test-PortListening -Port $Port) {
            Write-Host ""
            return $true
        }
        Write-Host "." -NoNewline
        Start-Sleep -Seconds 1
    }
    Write-Host ""
    return $false
}

function Refresh-UserPath {
    $machine = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $user    = [System.Environment]::GetEnvironmentVariable("Path", "User")
    if ($machine -and $user) {
        $env:Path = "$machine;$user"
    } elseif ($user) {
        $env:Path = $user
    } elseif ($machine) {
        $env:Path = $machine
    }
}

function Find-PlaywrightChromium {
    $base = Join-Path $env:LOCALAPPDATA "ms-playwright"
    if (-not (Test-Path $base)) { return $null }
    $dirs = Get-ChildItem -Path $base -Directory -Filter "chromium-*" -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending
    foreach ($d in $dirs) {
        $chrome = Join-Path $d.FullName "chrome-win\chrome.exe"
        if (Test-Path $chrome) { return $chrome }
        $chrome = Join-Path $d.FullName "chrome-win64\chrome.exe"
        if (Test-Path $chrome) { return $chrome }
    }
    return $null
}

Write-Host ""
Write-Host "[Forge] machine setup (Windows)" -ForegroundColor Cyan
Write-Host "-----------------------------------------"

# --- [1/7] Prerequisites -----------------------------------------------------
Write-StepHeader -Num 1 -Title "Checking prerequisites (git, python, node, npm)..."
function Get-MissingTools {
    $out = @()
    foreach ($cmd in @("git", "python", "node", "npm")) {
        $c = Get-Command $cmd -ErrorAction SilentlyContinue
        # The Microsoft Store "python" shortcut is a placeholder, not Python.
        if (-not $c -or ($cmd -eq "python" -and $c.Source -like "*\WindowsApps\*")) { $out += $cmd; continue }
        # Versions Forge needs: Python 3.10+ (memory), Node.js 18+ (Console).
        if ($cmd -eq "python") {
            & python -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
            if ($LASTEXITCODE -ne 0) { $out += $cmd }
        }
        if ($cmd -eq "node") {
            $major = 0; try { $major = [int]((& node -p "process.versions.node.split('.')[0]") 2>$null) } catch { }
            if ($major -lt 18) { $out += $cmd }
        }
    }
    return $out
}
function Update-SessionPath {
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}

$missing = Get-MissingTools
if ($missing.Count -gt 0 -and (Get-Command winget -ErrorAction SilentlyContinue)) {
    $ids = @()
    if ($missing -contains "git") { $ids += "Git.Git" }
    if ($missing -contains "python") { $ids += "Python.Python.3.12" }
    if ($missing -contains "node" -or $missing -contains "npm") { $ids += "OpenJS.NodeJS.LTS" }
    Write-Host "  Forge needs: $($missing -join ', ') (Git, Python 3.10+, Node.js 18+)" -ForegroundColor Yellow
    $ans = Read-Host "  Install them now with winget? Windows may ask for permission. [Y/n]"
    if ($ans -notmatch "^[nN]") {
        foreach ($id in $ids) {
            Write-Host "  Installing $id..."
            winget install --id $id -e --source winget --accept-source-agreements --accept-package-agreements --silent
        }
        Update-SessionPath
        $missing = Get-MissingTools
    }
}
if ($missing.Count -gt 0) {
    Write-Host "[ERROR] Missing prerequisites: $($missing -join ', ')" -ForegroundColor Red
    Write-Host "  Fix: winget install Git.Git Python.Python.3.12 OpenJS.NodeJS.LTS" -ForegroundColor Yellow
    Write-Host "  Then open a new PowerShell window and re-run this script."
    Set-StepResult -Name "Prerequisites" -Status "FAIL" -Detail ($missing -join ", ") -Required
    # Cannot continue without tools; still print summary below.
    $script:AbortSetup = $true
} else {
    $pyVer = & python --version 2>&1
    $nodeVer = & node --version 2>&1
    Set-StepResult -Name "Prerequisites" -Status "OK" -Detail "git, python ($pyVer), node ($nodeVer), npm"
    $script:AbortSetup = $false
}

# --- [2/7] Clone or update Forge ---------------------------------------------
if (-not $script:AbortSetup) {
    Write-StepHeader -Num 2 -Title "Installing Forge to $FORGE_DIR..."
    if (Test-Path (Join-Path $FORGE_DIR ".git")) {
        Write-Host "  Forge already present. (forge-update moves it to the newest release.)"
        Set-StepResult -Name "Forge install" -Status "OK" -Detail "present at $FORGE_DIR"
    } else {
        Write-Host "  Cloning $FORGE_REPO ..."
        git clone $FORGE_REPO $FORGE_DIR 2>&1 | ForEach-Object { Write-Host "  $_" }
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path (Join-Path $FORGE_DIR ".git"))) {
            Write-Host "  Fix: git clone $FORGE_REPO `"$FORGE_DIR`"" -ForegroundColor Yellow
            Set-StepResult -Name "Forge install" -Status "FAIL" -Detail "clone failed" -Required
            $script:AbortSetup = $true
        } else {
            & node (Join-Path $FORGE_DIR "forge-global\bin\forge-release.mjs") pin
            Set-StepResult -Name "Forge install" -Status "OK" -Detail "cloned to $FORGE_DIR"
        }
    }
    New-Item -ItemType Directory -Force -Path $LOG_DIR | Out-Null
} else {
    Write-StepHeader -Num 2 -Title "Installing Forge (skipped)"
    Set-StepResult -Name "Forge install" -Status "SKIPPED" -Detail "prerequisites missing"
}

# --- [3/7] Install mcp-memory-service ----------------------------------------
if (-not $script:AbortSetup) {
    Write-StepHeader -Num 3 -Title "Installing mcp-memory-service (provides memory binary)..."
    Write-Host "  Note: pip runs quietly; result printed below."
    python -m pip install mcp-memory-service --quiet
    $pipCode = $LASTEXITCODE
    Refresh-UserPath
    $memBin = Find-MemoryBinary
    if ($pipCode -ne 0) {
        Write-Host "  Fix: python -m pip install mcp-memory-service" -ForegroundColor Yellow
        Set-StepResult -Name "mcp-memory-service" -Status "FAIL" -Detail "pip exit $pipCode" -Required
    } elseif (-not $memBin) {
        Write-Host "  Fix: python -m pip install mcp-memory-service" -ForegroundColor Yellow
        Write-Host "  Then confirm: Get-Command memory" -ForegroundColor Yellow
        Set-StepResult -Name "mcp-memory-service" -Status "FAIL" -Detail "memory binary not found after install" -Required
    } else {
        Set-StepResult -Name "mcp-memory-service" -Status "OK" -Detail "memory at $memBin"
    }
} else {
    Write-StepHeader -Num 3 -Title "Installing mcp-memory-service (skipped)"
    Set-StepResult -Name "mcp-memory-service" -Status "SKIPPED" -Detail "earlier failure"
}

# --- [4/7] Install Windows service + wait for :8765 --------------------------
if (-not $script:AbortSetup) {
    Write-StepHeader -Num 4 -Title "Installing Layer 0 as Task Scheduler service..."
    $svcScript = Join-Path $FORGE_DIR "forge-global\scripts\windows\forge-service-install.ps1"
    if (-not (Test-Path $svcScript)) {
        Write-Host "  Fix: ensure Forge is installed, then re-run:" -ForegroundColor Yellow
        Write-Host "    & `"$svcScript`"" -ForegroundColor Yellow
        Set-StepResult -Name "Service install" -Status "FAIL" -Detail "forge-service-install.ps1 missing" -Required
        Set-StepResult -Name "agentmemory :8765" -Status "SKIPPED" -Detail "service install failed"
    } else {
        & $svcScript
        $svcCode = $LASTEXITCODE
        $task = Get-ScheduledTask -TaskName $TASK_NAME -ErrorAction SilentlyContinue
        if ($svcCode -ne 0 -or -not $task) {
            Write-Host "  Fix: & `"$svcScript`"" -ForegroundColor Yellow
            Set-StepResult -Name "Service install" -Status "FAIL" -Detail "task '$TASK_NAME' not registered (exit $svcCode)" -Required
            Set-StepResult -Name "agentmemory :8765" -Status "SKIPPED" -Detail "service install failed"
        } else {
            Set-StepResult -Name "Service install" -Status "OK" -Detail "task '$TASK_NAME' ($($task.State))"

            Write-Host "  Polling agentmemory on :8765..."
            if (Wait-PortListening -Port 8765 -TimeoutSec 120) {
                Set-StepResult -Name "agentmemory :8765" -Status "OK" -Detail "listening"
            } else {
                Write-Host "  Fix: Start-ScheduledTask -TaskName '$TASK_NAME'" -ForegroundColor Yellow
                Write-Host "  Or:  & `"$svcScript`"" -ForegroundColor Yellow
                Write-Host "  Logs: $LOG_DIR\agentmemory.log" -ForegroundColor Yellow
                Set-StepResult -Name "agentmemory :8765" -Status "FAIL" -Detail "not listening after 120s" -Required
            }
        }
    }
} else {
    Write-StepHeader -Num 4 -Title "Installing service (skipped)"
    Set-StepResult -Name "Service install" -Status "SKIPPED" -Detail "earlier failure"
    Set-StepResult -Name "agentmemory :8765" -Status "SKIPPED" -Detail "earlier failure"
}

# --- [5/7] Playwright --------------------------------------------------------
if (-not $script:AbortSetup) {
    Write-StepHeader -Num 5 -Title "Installing Playwright..."
    Write-Host "  Note: downloading Chromium, ~150 MB, can take several minutes; progress below."
    Write-Host "  [5a] npm install -g @playwright/mcp"
    npm install -g @playwright/mcp
    $npmCode = $LASTEXITCODE
    if ($npmCode -ne 0) {
        Write-Host "  Fix: npm install -g @playwright/mcp" -ForegroundColor Yellow
        Set-StepResult -Name "Playwright MCP" -Status "FAIL" -Detail "npm exit $npmCode" -Required
        Set-StepResult -Name "Playwright Chromium" -Status "SKIPPED" -Detail "MCP install failed"
    } else {
        Set-StepResult -Name "Playwright MCP" -Status "OK" -Detail "@playwright/mcp"
        Write-Host "  [5b] npx playwright install chromium"
        npx playwright install chromium
        $pwCode = $LASTEXITCODE
        $chrome = Find-PlaywrightChromium
        if ($pwCode -ne 0) {
            Write-Host "  Fix: npx playwright install chromium" -ForegroundColor Yellow
            Set-StepResult -Name "Playwright Chromium" -Status "FAIL" -Detail "npx exit $pwCode" -Required
        } elseif (-not $chrome) {
            Write-Host "  Fix: npx playwright install chromium" -ForegroundColor Yellow
            Set-StepResult -Name "Playwright Chromium" -Status "FAIL" -Detail "chromium binary not found under ms-playwright" -Required
        } else {
            Set-StepResult -Name "Playwright Chromium" -Status "OK" -Detail $chrome
        }
    }
} else {
    Write-StepHeader -Num 5 -Title "Installing Playwright (skipped)"
    Set-StepResult -Name "Playwright MCP" -Status "SKIPPED" -Detail "earlier failure"
    Set-StepResult -Name "Playwright Chromium" -Status "SKIPPED" -Detail "earlier failure"
}

# --- [6/7] PowerShell profile ------------------------------------------------
if (-not $script:AbortSetup) {
    Write-StepHeader -Num 6 -Title "Wiring PowerShell profile..."

    $profileDir = Split-Path $PROFILE -Parent
    New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
    if (-not (Test-Path $PROFILE)) {
        New-Item -ItemType File -Path $PROFILE | Out-Null
    }

    $forgeBlock = @"

# --- Forge -------------------------------------------------------------------
`$env:FORGE_DIR = "$FORGE_DIR"
function forge-start  { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-start.ps1" @args }
function forge-go     { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-go.ps1" @args }
function forge-ops    { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-ops.ps1" @args }
function forge-update { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-update.ps1" }
function forge-init   { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-init.ps1" @args }
function forge-first-run { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-first-run.ps1" @args }
function forge-doctor { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-doctor.ps1" @args }
function forge-open   { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-open.ps1" @args }
function forge-console { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-console.ps1" @args }
function forge-uninstall { & "`$env:FORGE_DIR\forge-global\scripts\windows\forge-uninstall.ps1" @args }
. "`$env:FORGE_DIR\forge-global\scripts\windows\forge-shell-hook.ps1"
# -----------------------------------------------------------------------------
"@

    # Insert a missing profile function before the shell-hook line (no duplicates).
    function Add-MissingForgeProfileFunction {
        param([string]$Name, [string]$ProfilePath)
        $content = Get-Content $ProfilePath -Raw -ErrorAction SilentlyContinue
        if (-not $content) { return $false }
        if ($content -match ("(?m)^\s*function\s+" + [regex]::Escape($Name) + "\b")) {
            return $false
        }
        $line = "function $Name { & `"`$env:FORGE_DIR\forge-global\scripts\windows\$Name.ps1`" @args }"
        $hookNeedle = '. "$env:FORGE_DIR\forge-global\scripts\windows\forge-shell-hook.ps1"'
        $idx = $content.IndexOf($hookNeedle)
        if ($idx -lt 0) { return $false }
        $nl = if ($content.Contains("`r`n")) { "`r`n" } else { "`n" }
        $content = $content.Insert($idx, $line + $nl)
        Set-Content -Path $ProfilePath -Value $content -NoNewline
        return $true
    }

    $alreadyConfigured = Select-String -Path $PROFILE -Pattern "forge-shell-hook" -Quiet 2>$null
    if ($alreadyConfigured) {
        $added = @()
        foreach ($fn in @("forge-first-run", "forge-doctor", "forge-console", "forge-open", "forge-uninstall")) {
            if (Add-MissingForgeProfileFunction -Name $fn -ProfilePath $PROFILE) {
                $added += $fn
            }
        }
        if ($added.Count -gt 0) {
            Set-StepResult -Name "PowerShell profile" -Status "OK" -Detail ("added " + ($added -join ", ") + " to $PROFILE")
        } else {
            Set-StepResult -Name "PowerShell profile" -Status "OK" -Detail "already configured ($PROFILE)"
        }
    } else {
        Add-Content -Path $PROFILE -Value $forgeBlock
        $check = Select-String -Path $PROFILE -Pattern "forge-shell-hook" -Quiet 2>$null
        if ($check) {
            Set-StepResult -Name "PowerShell profile" -Status "OK" -Detail "Forge block added to $PROFILE"
        } else {
            Write-Host "  Fix: add Forge block to $PROFILE (see forge-machine-setup.ps1)" -ForegroundColor Yellow
            Set-StepResult -Name "PowerShell profile" -Status "FAIL" -Detail "block missing after write" -Required
        }
    }

    $consolePs1 = Join-Path $PSScriptRoot "forge-console.ps1"
    if (Test-Path -LiteralPath $consolePs1) {
        try {
            & $consolePs1 -InstallShortcut -NoBrowser
            Set-StepResult -Name "Forge Console shortcuts" -Status "OK" -Detail "Desktop + Start Menu"
        } catch {
            Set-StepResult -Name "Forge Console shortcuts" -Status "SKIPPED" -Detail $_.Exception.Message
        }
    }
} else {
    Write-StepHeader -Num 6 -Title "Wiring PowerShell profile (skipped)"
    Set-StepResult -Name "PowerShell profile" -Status "SKIPPED" -Detail "earlier failure"
}

# --- [7/7] agent-skills ------------------------------------------------------
if (-not $script:AbortSetup) {
    Write-StepHeader -Num 7 -Title "Installing agent-skills..."
    $agentSkillsDir = Join-Path $env:USERPROFILE "agent-skills"
    if (Test-Path $agentSkillsDir) {
        Set-StepResult -Name "agent-skills" -Status "OK" -Detail "already present at $agentSkillsDir"
    } else {
        Write-Host "  Cloning addyosmani/agent-skills..."
        git clone https://github.com/addyosmani/agent-skills.git $agentSkillsDir 2>&1 | ForEach-Object { Write-Host "  $_" }
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path $agentSkillsDir)) {
            Write-Host "  Fix: git clone https://github.com/addyosmani/agent-skills.git `"$agentSkillsDir`"" -ForegroundColor Yellow
            Set-StepResult -Name "agent-skills" -Status "FAIL" -Detail "clone failed" -Required
        } else {
            Set-StepResult -Name "agent-skills" -Status "OK" -Detail $agentSkillsDir
        }
    }
} else {
    Write-StepHeader -Num 7 -Title "Installing agent-skills (skipped)"
    Set-StepResult -Name "agent-skills" -Status "SKIPPED" -Detail "earlier failure"
}

# --- Summary -----------------------------------------------------------------
Write-Host ""
Write-Host "-----------------------------------------"
Write-Host "[Forge] setup summary" -ForegroundColor Cyan
Write-Host ("{0,-28} {1,-8} {2}" -f "STEP", "STATUS", "DETAIL")
Write-Host ("{0,-28} {1,-8} {2}" -f "----", "------", "------")
foreach ($r in $script:StepResults) {
    $color = switch ($r.Status) {
        "OK"      { "Green" }
        "SKIPPED" { "Yellow" }
        default   { "Red" }
    }
    Write-Host ("{0,-28} {1,-8} {2}" -f $r.Name, $r.Status, $r.Detail) -ForegroundColor $color
}
Write-Host "-----------------------------------------"

if ($script:FailedRequired) {
    Write-Host "[FAIL] One or more required steps failed. Fix the commands above and re-run." -ForegroundColor Red
    exit 1
}

# Claude Code: the forge-projects skill works in every folder, so "add this to Forge" works anywhere.
$userSkill = Join-Path $env:USERPROFILE ".claude\skills\forge-projects"
$skillSrc = Join-Path $FORGE_DIR "forge-global\skills\forge-projects"
if ((Test-Path $skillSrc) -and -not (Test-Path $userSkill)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $userSkill -Parent) | Out-Null
    try { New-Item -ItemType Junction -Path $userSkill -Target $skillSrc | Out-Null } catch { Copy-Item -Recurse $skillSrc $userSkill }
}

Write-Host "[OK] Forge machine setup complete" -ForegroundColor Green
Write-Host ""
Write-Host "  Tip: Settings -> System -> For developers -> Developer Mode: ON (keeps rule files linked)"
Write-Host ""
Write-Host "Starting first-run setup wizard..." -ForegroundColor Cyan
Write-Host "-----------------------------------------"
Write-Host ""

$firstRunScript = Join-Path $FORGE_DIR "forge-global\scripts\windows\forge-first-run.ps1"
if (Test-Path $firstRunScript) {
    & $firstRunScript
    # Finish on the Console's Welcome screen.
    $consoleScript = Join-Path $FORGE_DIR "forge-global\scripts\windows\forge-console.ps1"
    if (Test-Path $consoleScript) {
        Write-Host "Opening the Forge Console..." -ForegroundColor Cyan
        try { & $consoleScript -Background } catch { Write-Host "  Run forge-console to open it." -ForegroundColor Yellow }
    }
} else {
    Write-Host "[WARNING] forge-first-run.ps1 not found. Run it manually after setup." -ForegroundColor Yellow
    Write-Host "  forge-first-run"
}
