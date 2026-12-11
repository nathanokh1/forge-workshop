# forge-console.ps1 — local Console on 127.0.0.1:8771 (and ::1 so localhost works)
param(
    [switch]$Background,
    [switch]$NoBrowser,
    [switch]$InstallShortcut,
    [switch]$InstallAutostart,
    [switch]$RemoveAutostart
)

$ErrorActionPreference = "Stop"

$scriptsWin = $PSScriptRoot
$forgeGlobal = Split-Path (Split-Path $scriptsWin -Parent) -Parent
if (-not $env:FORGE_DIR) {
    $env:FORGE_DIR = Split-Path $forgeGlobal -Parent
}

$port = if ($env:FORGE_CONSOLE_PORT) { $env:FORGE_CONSOLE_PORT } else { "8771" }
$hostName = if ($env:FORGE_CONSOLE_HOST) { $env:FORGE_CONSOLE_HOST } else { "127.0.0.1" }
$url = "http://127.0.0.1:${port}/"

$server = Join-Path $forgeGlobal "console\server.mjs"
$snap = Join-Path $forgeGlobal "bin\forge-console-snapshot.mjs"
$iconPath = Join-Path $forgeGlobal "console\icons\forge-console.ico"
$thisScript = $MyInvocation.MyCommand.Path

function Resolve-ForgeNodeExe {
    $candidates = @(
        (Join-Path $env:ProgramFiles "nodejs\node.exe"),
        (Join-Path ${env:ProgramFiles(x86)} "nodejs\node.exe")
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $cmd) { return $null }
    $all = @(Get-Command node -All -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })
    $durable = $all | Where-Object { $_ -and $_ -notmatch 'cursor-agent|agent-cli|cursor-agent-worker' } | Select-Object -First 1
    if ($durable) { return $durable }
    return $cmd.Source
}

function Test-PortOpen {
    param([string]$HostName, [int]$PortNum)
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect($HostName, $PortNum, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(500, $false)
        if (-not $ok) { $client.Close(); return $false }
        $client.EndConnect($iar)
        $client.Close()
        return $true
    } catch {
        return $false
    }
}

function Test-ForgeConsoleUp {
    param([string]$CheckUrl, [string]$HostName, [int]$PortNum)
    if (-not (Test-PortOpen -HostName $HostName -PortNum $PortNum)) { return $false }
    try {
        $r = Invoke-WebRequest -Uri $CheckUrl -UseBasicParsing -TimeoutSec 2
        return ($r.StatusCode -eq 200 -and $r.Content -match 'Forge Console')
    } catch {
        return $false
    }
}

function Open-ForgeConsoleBrowser {
    param([string]$OpenUrl)
    if ($NoBrowser) { return }
    try { Start-Process $OpenUrl | Out-Null } catch { }
}

function New-ForgeConsoleShortcut {
    param(
        [Parameter(Mandatory = $true)][string]$ShortcutPath,
        [Parameter(Mandatory = $true)][string]$TargetScript,
        [string]$Icon = ""
    )
    $dir = Split-Path $ShortcutPath -Parent
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($ShortcutPath)
    $sc.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $sc.Arguments = "-NoLogo -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$TargetScript`" -Background"
    $sc.WorkingDirectory = $env:FORGE_DIR
    $sc.Description = "Forge Console (local)"
    $sc.WindowStyle = 7
    if ($Icon -and (Test-Path -LiteralPath $Icon)) {
        $sc.IconLocation = "$Icon,0"
    }
    $sc.Save()
    return $ShortcutPath
}

# --- Install / remove helpers (no server start) --------------------------------
if ($InstallShortcut) {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $programs = Join-Path ([Environment]::GetFolderPath("StartMenu")) "Programs"
    $deskLnk = Join-Path $desktop "Forge Console.lnk"
    $startLnk = Join-Path $programs "Forge Console.lnk"
    New-ForgeConsoleShortcut -ShortcutPath $deskLnk -TargetScript $thisScript -Icon $iconPath | Out-Null
    New-ForgeConsoleShortcut -ShortcutPath $startLnk -TargetScript $thisScript -Icon $iconPath | Out-Null
    Write-Host "[OK] Desktop shortcut: $deskLnk"
    Write-Host "[OK] Start Menu shortcut: $startLnk"
    if (-not ($InstallAutostart -or $RemoveAutostart -or $Background)) { exit 0 }
}

if ($RemoveAutostart) {
    $startup = [Environment]::GetFolderPath("Startup")
    $lnk = Join-Path $startup "Forge Console.lnk"
    if (Test-Path -LiteralPath $lnk) {
        Remove-Item -LiteralPath $lnk -Force
        Write-Host "[OK] Removed autostart: $lnk"
    } else {
        Write-Host "[OK] No autostart shortcut at $lnk"
    }
    if (-not ($InstallAutostart -or $Background -or $InstallShortcut)) { exit 0 }
}

if ($InstallAutostart) {
    $startup = [Environment]::GetFolderPath("Startup")
    $lnk = Join-Path $startup "Forge Console.lnk"
    New-ForgeConsoleShortcut -ShortcutPath $lnk -TargetScript $thisScript -Icon $iconPath | Out-Null
    Write-Host "[OK] Autostart shortcut: $lnk"
    Write-Host "  (runs at logon with -Background; remove with: forge-console -RemoveAutostart)"
    if (-not $Background) { exit 0 }
}

# --- Serve --------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $server)) {
    Write-Host "[ERROR] Console server missing at $server" -ForegroundColor Red
    exit 1
}

$nodeExe = Resolve-ForgeNodeExe
if (-not $nodeExe) {
    Write-Host "[ERROR] Node.js required for forge-console (install from https://nodejs.org or ensure node is on PATH)" -ForegroundColor Red
    exit 1
}

$portNum = [int]$port
if (Test-ForgeConsoleUp -CheckUrl $url -HostName "127.0.0.1" -PortNum $portNum) {
    Write-Host "Forge Console already running at $url"
    Open-ForgeConsoleBrowser -OpenUrl $url
    exit 0
}

$env:FORGE_CONSOLE_PORT = "$port"
$env:FORGE_CONSOLE_HOST = "$hostName"

if (-not $Background -and (Test-Path -LiteralPath $snap)) {
    try {
        & $nodeExe $snap
    } catch {
        Write-Host "[WARN] snapshot rebuild failed: $_" -ForegroundColor Yellow
    }
}

if ($Background) {
    $proc = Start-Process -FilePath $nodeExe -ArgumentList @($server) `
        -WorkingDirectory (Split-Path $server -Parent) `
        -WindowStyle Hidden -PassThru
    $up = $false
    for ($i = 1; $i -le 40; $i++) {
        Start-Sleep -Milliseconds 250
        if (Test-ForgeConsoleUp -CheckUrl $url -HostName "127.0.0.1" -PortNum $portNum) { $up = $true; break }
        if ($proc.HasExited) { break }
    }
    if (-not $up) {
        Write-Host "[ERROR] Forge Console did not start on $url" -ForegroundColor Red
        exit 1
    }
    Write-Host "Forge Console -> $url (background PID $($proc.Id))"
    Write-Host "  Also try http://localhost:${port}/ (binds ::1 when available)"
    Open-ForgeConsoleBrowser -OpenUrl $url
    exit 0
}

Write-Host "Forge Console -> $url"
Write-Host "  Also try http://localhost:${port}/ (binds ::1 when available)"
Write-Host "  (leave this window open; Ctrl+C to stop)"
Open-ForgeConsoleBrowser -OpenUrl $url
& $nodeExe $server
exit $LASTEXITCODE
