# forge-doctor.ps1
# Health check for the Forge platform. Read-only - reports, never repairs.

param(
    [string]$ProjectRoot = ""
)

$core = Join-Path $PSScriptRoot "forge-ops-core.ps1"
if (Test-Path $core) { . $core }

$FORGE_DIR = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
if (-not $ProjectRoot) { $ProjectRoot = Find-ForgeProjectRoot }

$script:Fail = 0
$script:Warn = 0

function Report {
    param(
        [string]$Label,
        [ValidateSet("ok", "warn", "fail")][string]$State,
        [string]$Detail = "",
        [string]$Fix = ""
    )
    switch ($State) {
        "ok"   { $mark = "[OK]  "; $color = "Green" }
        "warn" { $mark = "[->]  "; $color = "Yellow"; $script:Warn++ }
        "fail" { $mark = "[XX]  "; $color = "Red";    $script:Fail++ }
    }
    Write-Host "$mark$Label" -ForegroundColor $color -NoNewline
    if ($Detail) { Write-Host "  $Detail" -ForegroundColor DarkGray } else { Write-Host "" }
    if ($Fix -and $State -ne "ok") { Write-Host "        -> $Fix" -ForegroundColor DarkCyan }
}

function Test-Port {
    param([int]$Port)
    try { return $null -ne (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) }
    catch { return $false }
}

Write-Host ""
Write-Host "Forge doctor" -ForegroundColor Cyan
Write-Host "============" -ForegroundColor Cyan
Write-Host ""

# --- The Charter (checked first - it gates autonomy) -------------------------
Write-Host "Charter" -ForegroundColor White
if ($ProjectRoot) {
    $charter = Join-Path $ProjectRoot ".cursor\rules\000-charter.mdc"
    if (-not (Test-Path $charter)) {
        Report "Charter present" "fail" "000-charter.mdc missing" "Run forge-init to restore it. Autonomous spawn stays disabled until then."
    } else {
        $text = Get-Content $charter -Raw
        $missing = @()
        if ($text -notmatch "Life above all")           { $missing += "Life above all" }
        if ($text -notmatch "No agent may amend the Ten") { $missing += "amendment clause" }
        if ($missing.Count -gt 0) {
            Report "Charter intact" "fail" "missing: $($missing -join ', ')" "No agent may amend the Charter. Restore it."
        } else {
            Report "Charter intact" "ok" "supreme law in force"
        }
    }
} else {
    Report "Charter present" "warn" "not inside a Forge project"
}

# --- Prerequisites ----------------------------------------------------------
Write-Host ""
Write-Host "Prerequisites" -ForegroundColor White

$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) { Report "Node.js" "ok" (& node --version) }
else { Report "Node.js" "fail" "not found" "Install Node.js 18+" }

# Get-Command finds the Microsoft Store alias stub, which is not a real Python.
# Only trust an interpreter that actually reports a version.
$pyVersion = $null
foreach ($exe in @("python", "py", "python3")) {
    try {
        $out = & $exe --version 2>&1
        if ($LASTEXITCODE -eq 0 -and "$out" -match "Python (\d+\.\d+(\.\d+)?)") {
            $pyVersion = $Matches[1]
            break
        }
    } catch { }
}
if ($pyVersion) { Report "Python" "ok" $pyVersion }
else { Report "Python" "warn" "no working interpreter" "forge-machine-setup.ps1 (needed for Layer 0)" }

$git = Get-Command git -ErrorAction SilentlyContinue
if ($git) { Report "git" "ok" } else { Report "git" "fail" "not found" "Install git" }

# --- Services ---------------------------------------------------------------
Write-Host ""
Write-Host "Services" -ForegroundColor White

if (Test-Port 8765) { Report "agentmemory (Layer 0)" "ok" ":8765 listening" }
else { Report "agentmemory (Layer 0)" "warn" ":8765 not listening" "forge-start" }

$task = Get-ScheduledTask -TaskName "ForgeAgentMemory" -ErrorAction SilentlyContinue
if ($task) { Report "agentmemory autostart" "ok" "Task Scheduler: $($task.State)" }
else { Report "agentmemory autostart" "warn" "no scheduled task" "forge-service-install.ps1 (survives reboot)" }

if ($ProjectRoot) {
    $port = Get-OpsPort -ProjectRoot $ProjectRoot
    if (Test-Port $port) { Report "Ops Hub" "ok" ":$port listening" }
    else { Report "Ops Hub" "warn" ":$port not listening" "forge-ops" }
}

# --- Orchestrator -----------------------------------------------------------
Write-Host ""
Write-Host "Orchestrator" -ForegroundColor White

if ($ProjectRoot) {
    $marker = Join-Path $ProjectRoot "memory\ops\.orchestrator.pid"
    if (Test-Path $marker) {
        $orchId = (Get-Content $marker -Raw).Trim()
        if ($orchId -and (Get-Process -Id $orchId -ErrorAction SilentlyContinue)) {
            Report "Poll loop" "ok" "pid $orchId"
        } else {
            Report "Poll loop" "warn" "stale pid file ($orchId)" "forge-start"
        }
    } else {
        Report "Poll loop" "warn" "not running" "forge-start"
    }

    $cfgPath = Join-Path $ProjectRoot "memory\ops\config.json"
    if (Test-Path $cfgPath) {
        try {
            $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
            $mode = $cfg.spawn_mode
            if ($mode -eq "sdk_local") {
                if ($env:CURSOR_API_KEY) {
                    Report "Spawn mode" "ok" "sdk_local - agents start themselves"
                } else {
                    Report "Spawn mode" "fail" "sdk_local but CURSOR_API_KEY missing" "forge-first-run, or set spawn_mode to prompt_file"
                }
            } else {
                Report "Spawn mode" "warn" "$mode - you paste next-prompt.md by hand" "Set spawn_mode to sdk_local in memory/ops/config.json"
            }
            Report "Caps" "ok" "max_runs_per_hour=$($cfg.max_runs_per_hour) max_concurrent=$($cfg.max_concurrent)"
        } catch {
            Report "config.json" "fail" "unreadable JSON" "Fix memory/ops/config.json"
        }
    } else {
        Report "config.json" "warn" "missing" "forge-go"
    }

    $sdk = Join-Path $FORGE_DIR "forge-global\orchestrator\node_modules\@cursor\sdk"
    $sdkDev = Join-Path $ProjectRoot "forge-global\orchestrator\node_modules\@cursor\sdk"
    if ((Test-Path $sdk) -or (Test-Path $sdkDev)) { Report "Cursor SDK" "ok" "installed" }
    else { Report "Cursor SDK" "warn" "not installed" "cd forge-global/orchestrator && npm install" }

    $blocked = Join-Path $ProjectRoot "memory\ops\BLOCKED.md"
    if (Test-Path $blocked) {
        $why = (Select-String -Path $blocked -Pattern "^\*\*Why:\*\*" | Select-Object -First 1).Line -replace "\*\*Why:\*\* ", ""
        Report "Blocked flag" "fail" $why "Resolve, then delete memory/ops/BLOCKED.md"
    } else {
        Report "Blocked flag" "ok" "nothing waiting on the Approver"
    }
}

# --- Connections ------------------------------------------------------------
Write-Host ""
Write-Host "Connections" -ForegroundColor White

function Get-EnvValue([string]$Name) {
    $v = [Environment]::GetEnvironmentVariable($Name)
    if (-not $v) { $v = [Environment]::GetEnvironmentVariable($Name, "User") }
    return $v
}
$FORGE_GLOBAL = Join-Path $FORGE_DIR "forge-global"
$configTool = Join-Path $FORGE_GLOBAL "bin\forge-config.mjs"
$mcpTool = Join-Path $FORGE_GLOBAL "bin\forge-mcp.mjs"
function Get-ForgeSetting([string]$Key) { try { (& node $configTool get $Key 2>$null | Out-String).Trim() } catch { "" } }

# Projects folder: config.json first (the setup wizard writes it there)
$projectsPath = Get-ForgeSetting "projectsPath"
if (-not $projectsPath) { $projectsPath = Get-EnvValue "YOUR_PROJECTS_PATH" }
if ($projectsPath -and (Test-Path $projectsPath)) { Report "Projects folder" "ok" $projectsPath }
elseif ($projectsPath) { Report "Projects folder" "fail" "$projectsPath doesn't exist" "forge-first-run -Reconfigure" }
else { Report "Projects folder" "fail" "not set" "forge-first-run" }

# GitHub: signed in with gh, or a token
$ghOk = $false
if (Get-Command gh -ErrorAction SilentlyContinue) { & gh auth status 2>$null | Out-Null; $ghOk = ($LASTEXITCODE -eq 0) }
if ($ghOk) { Report "GitHub" "ok" "signed in (gh)" }
elseif (Get-EnvValue "GITHUB_TOKEN") { Report "GitHub" "ok" "token set" }
else { Report "GitHub" "warn" "not signed in (optional)" "gh auth login --web" }

# Keys only matter for the tools that use them
$toolsOn = ""
try { $toolsOn = (& node $mcpTool list 2>$null | Out-String) } catch { }
$braveOn = $toolsOn -match "(?m)^on\s+brave-search"
if ($braveOn -and -not (Get-EnvValue "BRAVE_API_KEY")) { Report "Brave Search" "warn" "turned on but BRAVE_API_KEY isn't set" "forge-first-run -Reconfigure" }
elseif ($braveOn) { Report "Brave Search" "ok" "configured" }
foreach ($k in @(@{ Name = "Cursor API"; Var = "CURSOR_API_KEY" }, @{ Name = "Anthropic API"; Var = "ANTHROPIC_API_KEY" })) {
    if (Get-EnvValue $k.Var) { Report $k.Name "ok" "configured" } else { Report $k.Name "warn" "not set (optional)" }
}

# --- Memory -----------------------------------------------------------------
if ($ProjectRoot) {
    Write-Host ""
    Write-Host "Project memory" -ForegroundColor White
    foreach ($f in @(
        "memory\forge-changelog.md",
        "memory\backlog.md",
        "memory\map\doc-index.md",
        "memory\ops\state.json"
    )) {
        if (Test-Path (Join-Path $ProjectRoot $f)) { Report $f "ok" }
        else { Report $f "warn" "missing" "forge-go" }
    }
}

# --- Verdict ----------------------------------------------------------------
Write-Host ""
if ($script:Fail -gt 0) {
    Write-Host "$($script:Fail) failing, $($script:Warn) warning(s)." -ForegroundColor Red
    exit 1
} elseif ($script:Warn -gt 0) {
    Write-Host "Healthy with $($script:Warn) warning(s)." -ForegroundColor Yellow
    exit 0
} else {
    Write-Host "All checks passed." -ForegroundColor Green
    exit 0
}
