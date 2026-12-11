# Shared Forge Ops + bootstrap helpers (Windows)

function Get-ForgePaths {
    $forgeDir = $env:FORGE_DIR
    if (-not $forgeDir -or -not (Test-Path (Join-Path $forgeDir "forge-global"))) {
        $homeForge = Join-Path $env:USERPROFILE ".forge"
        if (Test-Path (Join-Path $homeForge "forge-global")) {
            $forgeDir = $homeForge
        }
    }
    if (-not $forgeDir -or -not (Test-Path (Join-Path $forgeDir "forge-global"))) {
        # Dev repo: script lives at .../forge-global/scripts/windows/
        $fromScript = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
        if (Test-Path (Join-Path $fromScript "scripts\windows\forge-init.ps1")) {
            $forgeDir = Split-Path $fromScript -Parent
        }
    }
    if (-not $forgeDir -or -not (Test-Path (Join-Path $forgeDir "forge-global"))) {
        $here = Get-Location
        if (Test-Path (Join-Path $here "forge-global\scripts\windows\forge-init.ps1")) {
            $forgeDir = $here.Path
        }
    }
    if (-not $forgeDir) { $forgeDir = Join-Path $env:USERPROFILE ".forge" }

    $forgeGlobal = Join-Path $forgeDir "forge-global"
    @{
        ForgeDir    = $forgeDir
        ForgeGlobal = $forgeGlobal
        ScriptsWin  = Join-Path $forgeGlobal "scripts\windows"
    }
}

function Find-ForgeProjectRoot {
    param([string]$Start = (Get-Location).Path)
    $dir = $Start
    while ($dir) {
        if (Test-Path (Join-Path $dir "memory\ops")) { return $dir }
        $parent = Split-Path $dir -Parent
        if ($parent -eq $dir) { break }
        $dir = $parent
    }
    return $null
}

function Get-OpsPort {
    param([string]$ProjectRoot)
    $projectFile = Join-Path $ProjectRoot "memory\ops\project.json"
    if (Test-Path $projectFile) {
        try {
            $p = Get-Content $projectFile -Raw | ConvertFrom-Json
            if ($p.ops_port) { return [int]$p.ops_port }
        } catch { }
    }
    return 8766
}

function Test-PortListening {
    param([int]$Port)
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        return ($null -ne $conn)
    } catch { return $false }
}

function Start-ForgeOpsServer {
    param(
        [string]$ProjectRoot,
        [int]$Port = 0
    )
    $opsDir = Join-Path $ProjectRoot "memory\ops"
    $serverFile = Join-Path $opsDir ".ops-server.mjs"
    if (-not (Test-Path $serverFile)) {
        throw "Ops server missing. Re-run forge-init in this project."
    }
    if ($Port -le 0) { $Port = Get-OpsPort -ProjectRoot $ProjectRoot }

    if (Test-PortListening -Port $Port) {
        return @{ Port = $Port; Started = $false; Url = "http://127.0.0.1:$Port/hub.html" }
    }

    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { throw "Node.js required for Forge Hub." }

    $env:FORGE_OPS_PORT = $Port
    Start-Process `
        -FilePath $node.Source `
        -ArgumentList $serverFile `
        -WorkingDirectory $opsDir `
        -WindowStyle Hidden `
        -PassThru | Out-Null
    Start-Sleep -Seconds 1
    return @{ Port = $Port; Started = $true; Url = "http://127.0.0.1:$Port/hub.html" }
}

function Write-ForgeConnections {
    param([string]$ProjectRoot)

    $opsDir = Join-Path $ProjectRoot "memory\ops"
    New-Item -ItemType Directory -Force -Path $opsDir | Out-Null

    $checks = @()

    $nodeOk = $null -ne (Get-Command node -ErrorAction SilentlyContinue)
    $checks += @{
        id       = "node"
        label    = "Node.js"
        required = $true
        status   = if ($nodeOk) { "ok" } else { "missing" }
        detail   = if ($nodeOk) { "Installed" } else { "Install Node.js 18+" }
        action   = if ($nodeOk) { $null } else { "https://nodejs.org" }
    }

    $pyOk = $null -ne (Get-Command python -ErrorAction SilentlyContinue)
    $checks += @{
        id       = "python"
        label    = "Python (Layer 0)"
        required = $true
        status   = if ($pyOk) { "ok" } else { "missing" }
        detail   = if ($pyOk) { "Installed" } else { "winget install Python.Python.3.13" }
        action   = if ($pyOk) { $null } else { "winget install Python.Python.3.13" }
    }

    $amOk = Test-PortListening -Port 8765
    $checks += @{
        id       = "agentmemory"
        label    = "agentmemory RAG"
        required = $true
        status   = if ($amOk) { "ok" } else { "missing" }
        detail   = if ($amOk) { "Running on :8765" } else { "Not running - forge-start will try to start it" }
    }

    foreach ($item in @(
        @{ id = "github_token"; label = "GitHub token"; env = "GITHUB_TOKEN"; required = $true
           how = "github.com/settings/tokens - repo, workflow scopes" }
        @{ id = "brave_api_key"; label = "Brave Search"; env = "BRAVE_API_KEY"; required = $true
           how = "api.search.brave.com - API Keys tab" }
        @{ id = "cursor_api_key"; label = "Cursor API (auto agents)"; env = "CURSOR_API_KEY"; required = $false
           how = "cursor.com/settings - API Keys (optional Phase 2)" }
        @{ id = "anthropic_api_key"; label = "Anthropic API (computer use)"; env = "ANTHROPIC_API_KEY"; required = $false
           how = "console.anthropic.com - optional desktop automation only" }
        @{ id = "projects_path"; label = "Projects folder"; env = "YOUR_PROJECTS_PATH"; required = $true
           how = "Folder where your repos live" }
    )) {
        $val = [Environment]::GetEnvironmentVariable($item.env, "Process")
        if (-not $val) { $val = [Environment]::GetEnvironmentVariable($item.env, "User") }
        $set = $val -and $val.Trim().Length -gt 0
        $checks += @{
            id       = $item.id
            label    = $item.label
            required = $item.required
            status   = if ($set) { "ok" } else { "missing" }
            detail   = if ($set) { "Configured" } else { $item.how }
            action   = if ($set) { $null } else { "forge-first-run" }
        }
    }

    $readyRequired = ($checks | Where-Object { $_.required -and $_.status -ne "ok" }).Count -eq 0

    $payload = @{
        updated_at = (Get-Date).ToUniversalTime().ToString("o")
        project    = Split-Path $ProjectRoot -Leaf
        ready      = $readyRequired
        checks     = $checks
    }

    $path = Join-Path $opsDir "connections.json"
    $payload | ConvertTo-Json -Depth 5 | Set-Content -Path $path -Encoding UTF8
    return $payload
}

function Write-ForgeProjectMeta {
    param(
        [string]$ProjectRoot,
        [string]$Mode = "new"
    )
    $opsDir = Join-Path $ProjectRoot "memory\ops"
    $port = 8766
    while ((Test-PortListening -Port $port) -and $port -lt 8866) { $port++ }

    # Update only the fields this function owns. Keep everything else (e.g. the
    # linear block written by forge-linear-link), and keep the first init time.
    $file = Join-Path $opsDir "project.json"
    $meta = $null
    if (Test-Path $file) {
        try { $meta = (Get-Content $file -Raw) -replace "^﻿", "" | ConvertFrom-Json } catch { $meta = $null }
    }
    if (-not $meta) { $meta = [pscustomobject]@{} }

    $updates = [ordered]@{
        name     = Split-Path $ProjectRoot -Leaf
        path     = $ProjectRoot
        mode     = $Mode
        ops_port = $port
        hub_url  = "http://127.0.0.1:$port/hub.html"
    }
    if (-not $meta.PSObject.Properties["initialized_at"]) {
        $updates["initialized_at"] = (Get-Date).ToUniversalTime().ToString("o")
    }
    foreach ($k in $updates.Keys) {
        $meta | Add-Member -NotePropertyName $k -NotePropertyValue $updates[$k] -Force
    }
    $meta | ConvertTo-Json -Depth 8 | Set-Content $file -Encoding UTF8
    return $meta
}

function Start-ForgeOrchestrator {
    param(
        [string]$ProjectRoot,
        [switch]$Once
    )
    $paths = Get-ForgePaths
    $candidates = @(
        (Join-Path $paths.ForgeGlobal "orchestrator\index.js"),
        (Join-Path $paths.ForgeDir "orchestrator\index.js")
    )
    $indexJs = $null
    foreach ($c in $candidates) {
        if (Test-Path $c) { $indexJs = $c; break }
    }
    if (-not $indexJs) { return $false }

    $orchDir = Split-Path $indexJs -Parent
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { return $false }

    $args = @($indexJs, "--project", $ProjectRoot)
    if ($Once) { $args += "--once" }

    if ($Once) {
        Push-Location $orchDir
        try { & $node.Source @args } finally { Pop-Location }
        return $true
    }

    # Background poll loop — one per project (marker file)
    $marker = Join-Path $ProjectRoot "memory\ops\.orchestrator.pid"
    if (Test-Path $marker) {
        try {
            $oldPid = Get-Content $marker -Raw
            if ($oldPid -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) {
                return $true
            }
        } catch { }
    }

    $proc = Start-Process `
        -FilePath $node.Source `
        -ArgumentList $args `
        -WorkingDirectory $orchDir `
        -WindowStyle Hidden `
        -PassThru
  Set-Content -Path $marker -Value $proc.Id
    return $true
}

function Open-ForgeHub {
    param([string]$Url)
    Start-Process $url
}
