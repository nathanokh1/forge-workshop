# forge-init.ps1
# Wire Forge into the current project (Windows, PS 5.1+).
# Called automatically by forge-shell-hook when you cd into a new git repo,
# or manually: forge-init / forge-init -Existing / forge-init -Silent
#
# Symlinks require Developer Mode (Settings -> For Developers -> ON).
# Without it, directories use junctions and files are copied.

param(
    [switch]$Existing,
    [switch]$Silent
)

$ErrorActionPreference = "Stop"

if (-not $env:FORGE_DIR -or -not (Test-Path (Join-Path $env:FORGE_DIR "forge-global"))) {
    $homeForge = Join-Path $env:USERPROFILE ".forge"
    if (Test-Path (Join-Path $homeForge "forge-global")) {
        $env:FORGE_DIR = $homeForge
    } else {
        $forgeGlobalFromScript = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
        if (Test-Path (Join-Path $forgeGlobalFromScript ".cursor\agents")) {
            $env:FORGE_DIR = Split-Path $forgeGlobalFromScript -Parent
        }
    }
}

$FORGE_DIR    = $env:FORGE_DIR
$FORGE_GLOBAL = Join-Path $FORGE_DIR "forge-global"
$HERE         = (Get-Location).Path

# --- Symlink capability check ------------------------------------------------
function Test-SymlinkSupport {
    # "newitem": PowerShell can make symlinks (admin, or PowerShell 7 with Developer Mode).
    # "mklink":  only cmd's mklink can (Windows PowerShell 5.1 with Developer Mode, no admin).
    # "none":    no symlinks; folders use junctions and files are copied.
    $testLink   = Join-Path $env:TEMP "forge_symlink_test"
    $testTarget = Join-Path $env:TEMP "forge_symlink_target.txt"
    Set-Content -Path $testTarget -Value "x"
    $mode = "none"
    try {
        New-Item -ItemType SymbolicLink -Path $testLink -Target $testTarget -ErrorAction Stop | Out-Null
        $mode = "newitem"
    } catch {
        cmd /c mklink "`"$testLink`"" "`"$testTarget`"" 2>&1 | Out-Null
        if ((Get-Item -LiteralPath $testLink -Force -ErrorAction SilentlyContinue).LinkType -eq "SymbolicLink") { $mode = "mklink" }
    }
    if (Test-Path -LiteralPath $testLink) { [IO.File]::Delete($testLink) }
    Remove-Item $testTarget -Force -ErrorAction SilentlyContinue
    return $mode
}

$SymlinkMode = Test-SymlinkSupport
$SymlinksAvailable = $SymlinkMode -ne "none"

function New-ForgeFileLink([string]$LinkPath, [string]$Target) {
    if ($SymlinkMode -eq "newitem") { New-Item -ItemType SymbolicLink -Path $LinkPath -Target $Target | Out-Null }
    elseif ($SymlinkMode -eq "mklink") { cmd /c mklink "`"$LinkPath`"" "`"$Target`"" | Out-Null }
    else { Copy-Item -Path $Target -Destination $LinkPath -Force }
}

function New-ForgeLink {
    param(
        [string]$LinkPath,
        [string]$Target,
        [switch]$IsFile
    )
    if (Test-Path $LinkPath) {
        # An old copy of a Forge file becomes a link once links work, if it's unchanged.
        $item = Get-Item -LiteralPath $LinkPath -Force
        if ($IsFile -and $SymlinksAvailable -and -not $item.LinkType -and (Test-Path $Target) -and
            (Get-FileHash -LiteralPath $LinkPath).Hash -eq (Get-FileHash -LiteralPath $Target).Hash) {
            [IO.File]::Delete($LinkPath)
            New-ForgeFileLink $LinkPath $Target
        }
        return
    }
    if ($IsFile) {
        New-ForgeFileLink $LinkPath $Target
    } else {
        if ($SymlinkMode -eq "newitem") {
            New-Item -ItemType SymbolicLink -Path $LinkPath -Target $Target | Out-Null
        } else {
            # Junctions work for folders without admin or Developer Mode
            cmd /c mklink /J "`"$LinkPath`"" "`"$Target`"" | Out-Null
        }
    }
}

# --- Auto-detect existing vs new ---------------------------------------------
if (-not $Existing) {
    $indicators = @(
        "package.json", "requirements.txt", "Gemfile", "go.mod",
        "src", "app", "lib", ".cursor\rules", "README.md"
    )
    foreach ($i in $indicators) {
        if (Test-Path (Join-Path $HERE $i)) { $Existing = $true; break }
    }
}

$mode = if ($Existing) { "existing" } else { "new" }
if (-not $Silent) {
    Write-Host "[Forge] forge-init ($mode)" -ForegroundColor Cyan
    if (-not $SymlinksAvailable) {
        Write-Host "  [WARNING] Symlinks unavailable - using junctions + copies." -ForegroundColor Yellow
        Write-Host "    Enable Developer Mode: Settings -> For Developers -> ON" -ForegroundColor Yellow
    }
}

# --- .cursor directory -------------------------------------------------------
$cursorRules = Join-Path $HERE ".cursor\rules"
New-Item -ItemType Directory -Force -Path $cursorRules | Out-Null

# Agents: a real folder in each project, with one link per Forge role. A project's
# own agents (and pack agents) are real files that stay in that project.
$projAgents = Join-Path $HERE ".cursor\agents"
$globalAgents = Join-Path $FORGE_GLOBAL ".cursor\agents"
$isGlobalItself = ([IO.Path]::GetFullPath($projAgents).TrimEnd('\') -ieq [IO.Path]::GetFullPath($globalAgents).TrimEnd('\'))
if (-not $isGlobalItself) {
    $existingAgents = Get-Item -LiteralPath $projAgents -Force -ErrorAction SilentlyContinue
    if ($existingAgents -and ($existingAgents.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        # Old layout: the whole folder was a link to the global agents. Remove only the
        # link. rmdir on a junction or symlink never touches what it points to;
        # Remove-Item -Recurse would delete the global agents through the link.
        $before = @(Get-ChildItem -LiteralPath $globalAgents -File).Count
        cmd /c rmdir "`"$projAgents`"" | Out-Null
        $after = @(Get-ChildItem -LiteralPath $globalAgents -File).Count
        if ($after -ne $before) {
            Write-Host "  [ERROR] Global agents changed while unlinking ($before -> $after). Stopping." -ForegroundColor Red
            exit 1
        }
        if (-not $Silent) { Write-Host "  [~] .cursor\agents is now a real folder (one link per Forge role)" -ForegroundColor Green }
    }
    New-Item -ItemType Directory -Force -Path $projAgents | Out-Null
    Get-ChildItem -LiteralPath $globalAgents -Filter "*.md" -File | ForEach-Object {
        New-ForgeLink -LinkPath (Join-Path $projAgents $_.Name) -Target $_.FullName -IsFile
    }
}

$globalRules = Join-Path $FORGE_GLOBAL ".cursor\rules"

# The Approver's own Charter page: made once from the template, never overwritten.
$myCharter = Join-Path $globalRules "001-my-charter.mdc"
$myCharterTemplate = Join-Path $FORGE_GLOBAL "templates\my-charter.mdc"
if (-not (Test-Path $myCharter) -and (Test-Path $myCharterTemplate)) {
    $approver = ""
    $cfgPath = Join-Path $FORGE_DIR "config.json"
    if (Test-Path $cfgPath) {
        try { $approver = ((Get-Content $cfgPath -Raw) -replace "^﻿", "" | ConvertFrom-Json).approver } catch { }
    }
    if (-not $approver) { $approver = "(your name)" }
    $text = (Get-Content $myCharterTemplate -Raw).Replace("{{APPROVER}}", $approver)
    [System.IO.File]::WriteAllText($myCharter, $text, (New-Object System.Text.UTF8Encoding $false))
    if (-not $Silent) { Write-Host "  [+] Your Charter page: $myCharter" -ForegroundColor Green }
}

Get-ChildItem -Path $globalRules -Filter "*.mdc" | ForEach-Object {
    $dest = Join-Path $cursorRules $_.Name
    New-ForgeLink -LinkPath $dest -Target $_.FullName -IsFile
}

# Build your MCP list (templates\mcp-servers.json + config.json) before linking it.
if (Get-Command node -ErrorAction SilentlyContinue) { & node (Join-Path $FORGE_GLOBAL "bin\forge-mcp.mjs") 2>$null }
New-ForgeLink -LinkPath (Join-Path $HERE ".cursor\mcp.json") `
              -Target (Join-Path $FORGE_GLOBAL ".cursor\mcp.json") -IsFile

New-ForgeLink -LinkPath (Join-Path $HERE "skills")   -Target (Join-Path $FORGE_GLOBAL "skills")
New-ForgeLink -LinkPath (Join-Path $HERE ".obsidian") -Target (Join-Path $FORGE_GLOBAL ".obsidian")

foreach ($f in @("FORGE-EXPLAINED.md", "CODEBASE.md", "SESSION-START.md", "GETTING-STARTED.md")) {
    New-ForgeLink -LinkPath (Join-Path $HERE $f) `
                  -Target (Join-Path $FORGE_GLOBAL $f) -IsFile
}

# --- Per-project memory (real files) -----------------------------------------
foreach ($d in @("memory\learnings", "memory\map", "memory\ops", "docs", "docs\console", "tests\evals")) {
    New-Item -ItemType Directory -Force -Path (Join-Path $HERE $d) | Out-Null
}

# Starter Console rooms (do not overwrite an existing one)
$consoleJson = Join-Path $HERE "docs\console\console.json"
$consoleTemplate = Join-Path $FORGE_GLOBAL "templates\console\console.json"
if (-not (Test-Path $consoleJson) -and (Test-Path $consoleTemplate)) {
    Copy-Item -Path $consoleTemplate -Destination $consoleJson
    try {
        $cj = Get-Content $consoleJson -Raw | ConvertFrom-Json
        $cj.title = Split-Path $HERE -Leaf
        # No byte-order mark: Node's JSON.parse and other tools reject it.
        [System.IO.File]::WriteAllText($consoleJson, ($cj | ConvertTo-Json -Depth 40), (New-Object System.Text.UTF8Encoding $false))
    } catch { }
}

function Copy-Template {
    param([string]$Template, [string]$Dest)
    $src  = Join-Path $FORGE_GLOBAL "templates\$Template"
    $dst  = Join-Path $HERE $Dest
    if (-not (Test-Path $dst)) { Copy-Item -Path $src -Destination $dst }
}

Copy-Template "forge-changelog.md"  "memory\forge-changelog.md"
Copy-Template "backlog.md"          "memory\backlog.md"
Copy-Template "LEARNINGS.md"        "memory\learnings\LEARNINGS.md"
Copy-Template "ERRORS.md"           "memory\learnings\ERRORS.md"
Copy-Template "FEATURE_REQUESTS.md" "memory\learnings\FEATURE_REQUESTS.md"
Copy-Template "capability-map.md"   "memory\map\capability-map.md"
Copy-Template "doc-index.md"        "memory\map\doc-index.md"
Copy-Template "app-graph.md"        "memory\map\app-graph.md"
Copy-Template "mcp-map.md"          "memory\map\mcp-map.md"

# Ops layer (orchestrator + dashboard)
$opsTemplateDir = Join-Path $FORGE_GLOBAL "templates\ops"
if (Test-Path $opsTemplateDir) {
    Get-ChildItem -Path $opsTemplateDir -File | ForEach-Object {
        $dest = Join-Path (Join-Path $HERE "memory\ops") $_.Name
        if (-not (Test-Path $dest)) { Copy-Item -Path $_.FullName -Destination $dest }
    }
}

# --- Project override rule ---------------------------------------------------
$projectRule = Join-Path $HERE ".cursor\rules\project.mdc"
if (-not (Test-Path $projectRule)) {
    $PROJECT = Split-Path $HERE -Leaf
    $ruleContent = @"
---
description: Project-specific rules for $PROJECT. Extends global Forge.
globs:
alwaysApply: true
---
# Project: $PROJECT
# Stack, conventions, and overrides specific to this project.
# The global Forge constitution applies automatically.
## Stack overrides
## Conventions
## Notes
"@
    Set-Content -Path $projectRule -Value $ruleContent
}

# --- .gitignore --------------------------------------------------------------
$gitignoreDest = Join-Path $HERE ".gitignore"
if (-not (Test-Path $gitignoreDest)) {
    Copy-Item -Path (Join-Path $FORGE_GLOBAL "templates\gitignore") -Destination $gitignoreDest
}
# Security ratings and findings never go in git, even in a .gitignore made before Forge.
$ignoreLines = @(Get-Content -Path $gitignoreDest -ErrorAction SilentlyContinue | ForEach-Object { $_.Trim() })
if (-not ($ignoreLines | Where-Object { $_ -match '^/?\.forge/(security/?)?$' })) {
    $raw = [System.IO.File]::ReadAllText($gitignoreDest)
    $prefix = if ($raw.Length -gt 0 -and -not $raw.EndsWith("`n")) { "`r`n" } else { "" }
    [System.IO.File]::AppendAllText($gitignoreDest, $prefix + "# Forge security ratings and findings stay on this computer`r`n.forge/security/`r`n")
}

# --- Register in global capability map --------------------------------------
$PROJECT   = Split-Path $HERE -Leaf
$TIMESTAMP = (Get-Date -Format "yyyy-MM-dd HH:mm")
$capMap    = Join-Path $FORGE_DIR "forge-global\memory\map\capability-map.md"

if (Test-Path $capMap) {
    $alreadyListed = Select-String -Path $capMap -Pattern $PROJECT -Quiet 2>$null
    if (-not $alreadyListed) {
        $gitResult = $null
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try { $gitResult = git remote get-url origin 2>$null } catch { $gitResult = $null }
        $ErrorActionPreference = $prevEap
        if (-not $gitResult) { $gitResult = $null }
        $remoteUrl = if ($gitResult) { $gitResult } else { "_(local)_" }
        Add-Content -Path $capMap -Value ""
        Add-Content -Path $capMap -Value "| $PROJECT | _(set by forge-setup)_ | _(set by forge-setup)_ | $remoteUrl |"
    }
}

# --- Log to global forge-changelog ------------------------------------------
$globalLog = Join-Path $FORGE_DIR "forge-global\memory\forge-changelog.md"
if (Test-Path $globalLog) {
    Add-Content -Path $globalLog -Value ""
    Add-Content -Path $globalLog -Value "### $TIMESTAMP"
    Add-Content -Path $globalLog -Value "- SETUP: forge-init -- $PROJECT ($mode)"
    Add-Content -Path $globalLog -Value "  path: $HERE"
}

# --- Linear stub in project.json (link via agent + Linear MCP) --------------
$opsPj = Join-Path $HERE "memory\ops\project.json"
if (Test-Path $opsPj) {
    try {
        $pjObj = Get-Content $opsPj -Raw | ConvertFrom-Json
        if (-not $pjObj.linear) {
            $pjObj | Add-Member -NotePropertyName linear -NotePropertyValue ([pscustomobject]@{
                projectId    = $null
                projectUrl   = $null
                milestones   = @{}
                lastOpenedAt = $null
            }) -Force
        }
        if (-not $pjObj.name) { $pjObj | Add-Member -NotePropertyName name -NotePropertyValue $PROJECT -Force }
        $pjObj.path = $HERE
        [System.IO.File]::WriteAllText($opsPj, ($pjObj | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding $false))
    } catch { }
}

# --- Register this project in ~/.forge/config.json for the multi-project Console
try {
    $cfgPath = Join-Path $FORGE_DIR "config.json"
    $cfgTemplate = Join-Path $FORGE_GLOBAL "templates\config.json"
    if (Test-Path $cfgPath) {
        $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
    } elseif (Test-Path $cfgTemplate) {
        $cfg = Get-Content $cfgTemplate -Raw | ConvertFrom-Json
    } else {
        $cfg = [pscustomobject]@{
            projects = @()
            forgeConsole = [pscustomobject]@{ url = "http://127.0.0.1:8771" }
        }
    }
    if (-not $cfg.projects) { $cfg | Add-Member -NotePropertyName projects -NotePropertyValue @() -Force }
    $list = @($cfg.projects)
    $already = $false
    foreach ($p in $list) {
        if ($p.path -and ((Resolve-Path -LiteralPath $p.path -ErrorAction SilentlyContinue).Path -eq $HERE)) { $already = $true }
    }
    if (-not $already) {
        $id = ($PROJECT.ToLower() -replace '[^a-z0-9]+','-').Trim('-')
        if (-not $id) { $id = "project" }
        $list += [pscustomobject]@{ id = $id; name = $PROJECT; path = $HERE }
        $cfg.projects = $list
    }
    if (-not $cfg.forgeConsole -or -not $cfg.forgeConsole.url) {
        $cfg | Add-Member -NotePropertyName forgeConsole -NotePropertyValue ([pscustomobject]@{ url = "http://127.0.0.1:8771" }) -Force
    }
    New-Item -ItemType Directory -Force -Path $FORGE_DIR | Out-Null
    [System.IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding $false))
} catch { }

# --- Claude Code, Grok Build and other AGENTS.md agents ----------------------
$agentsGen = Join-Path $FORGE_GLOBAL "bin\forge-agents.mjs"
if ((Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path $agentsGen)) {
    $agentArgs = @($agentsGen, $HERE)
    if ($Silent) { $agentArgs += "--quiet" }
    & node @agentArgs
} elseif (-not $Silent) {
    Write-Host "  [WARNING] Node not found: AGENTS.md and Claude Code setup skipped" -ForegroundColor Yellow
}

if (-not $Silent) {
    Write-Host "[OK] Forge ready in $HERE" -ForegroundColor Green
    Write-Host "  Run forge-go to start Hub + services, or open Cursor or Claude Code directly"
    Write-Host "  Linear: ask the agent to link (or run forge-linear-link) after Linear MCP is signed in"
}

# Bootstrap ops metadata when core module available
$core = Join-Path $FORGE_GLOBAL "scripts\windows\forge-ops-core.ps1"
if (Test-Path $core) {
    . $core
    Write-ForgeProjectMeta -ProjectRoot $HERE -Mode $mode | Out-Null
    Write-ForgeConnections -ProjectRoot $HERE | Out-Null
}
