# forge-tray.ps1: Forge in the Windows tray (notification area).
#
# Keeps the Forge Console running in the background with no terminal windows, and gives it
# a tray icon:
#   Open Forge Console
#   Pause background checks / Resume   (update checks and the automatic library sync)
#   Start / Stop / Restart the Console
#   Settings > Start Forge when Windows starts
#              Open the Console when Forge starts
#   Quit Forge                          (stops the Console and closes the tray icon)
#
# Start it with forge-tray.vbs (no window at all). Only one tray runs at a time; starting
# it again with -Open just opens the Console. Settings live in %LOCALAPPDATA%\Forge\tray.json.
param(
    [switch]$Open,        # open the Console in the browser once it's up
    [switch]$AtLogon      # started by Windows at sign-in: follow the "open at start" setting
)

$ErrorActionPreference = "Stop"

$scriptsWin  = $PSScriptRoot
$forgeGlobal = Split-Path (Split-Path $scriptsWin -Parent) -Parent
if (-not $env:FORGE_DIR) { $env:FORGE_DIR = Split-Path $forgeGlobal -Parent }

$port     = if ($env:FORGE_CONSOLE_PORT) { [int]$env:FORGE_CONSOLE_PORT } else { 8771 }
$base     = "http://127.0.0.1:$port"
$server   = Join-Path $forgeGlobal "console\server.mjs"
$iconPath = Join-Path $forgeGlobal "console\icons\forge-console.ico"
$launcher = Join-Path $scriptsWin "forge-tray.vbs"
$dataDir  = Join-Path $env:LOCALAPPDATA "Forge"
$settingsFile = Join-Path $dataDir "tray.json"
$startupDir   = [Environment]::GetFolderPath("Startup")
$startupLnk   = Join-Path $startupDir "Forge.lnk"
$oldStartupLnk = Join-Path $startupDir "Forge Console.lnk"

# --- One tray at a time ---------------------------------------------------------
$created = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\ForgeTray", [ref]$created)
if (-not $created) {
    # Already running: open the Console if that's what was asked.
    if ($Open) { try { Start-Process "$base/" | Out-Null } catch { } }
    exit 0
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# --- Settings -------------------------------------------------------------------
function Read-TraySettings {
    $s = @{ openAtStart = $false }
    try {
        if (Test-Path -LiteralPath $settingsFile) {
            $j = Get-Content -LiteralPath $settingsFile -Raw | ConvertFrom-Json
            if ($null -ne $j.openAtStart) { $s.openAtStart = [bool]$j.openAtStart }
        }
    } catch { }
    return $s
}
function Save-TraySettings($s) {
    New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
    $json = (@{ openAtStart = [bool]$s.openAtStart } | ConvertTo-Json)
    [System.IO.File]::WriteAllText($settingsFile, $json, (New-Object System.Text.UTF8Encoding $false))
}

function Test-Autostart { return (Test-Path -LiteralPath $startupLnk) }
function Set-Autostart([bool]$on) {
    if ($on) {
        $wsh = New-Object -ComObject WScript.Shell
        $sc = $wsh.CreateShortcut($startupLnk)
        $sc.TargetPath = Join-Path $env:SystemRoot "System32\wscript.exe"
        $sc.Arguments = "`"$launcher`" -AtLogon"
        $sc.WorkingDirectory = $env:FORGE_DIR
        $sc.Description = "Forge (tray icon and Console)"
        if (Test-Path -LiteralPath $iconPath) { $sc.IconLocation = "$iconPath,0" }
        $sc.Save()
    } elseif (Test-Path -LiteralPath $startupLnk) {
        Remove-Item -LiteralPath $startupLnk -Force
    }
    # The older autostart started the Console without the tray; this one replaces it.
    if (Test-Path -LiteralPath $oldStartupLnk) { Remove-Item -LiteralPath $oldStartupLnk -Force }
}

# --- The Console ----------------------------------------------------------------
function Resolve-NodeExe {
    foreach ($c in @((Join-Path $env:ProgramFiles "nodejs\node.exe"), (Join-Path ${env:ProgramFiles(x86)} "nodejs\node.exe"))) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    $all = @(Get-Command node -All -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })
    $durable = $all | Where-Object { $_ -and $_ -notmatch 'cursor-agent|agent-cli|cursor-agent-worker' } | Select-Object -First 1
    if ($durable) { return $durable }
    if ($all.Count) { return $all[0] }
    return $null
}

function Get-ConsoleStatus {
    try {
        $r = Invoke-RestMethod -Uri "$base/api/console/status" -TimeoutSec 2
        if ($r.ok) { return $r }
    } catch { }
    return $null
}

function Invoke-ConsolePost([string]$path, [string]$body = "{}") {
    try {
        Invoke-RestMethod -Method Post -Uri "$base$path" -TimeoutSec 5 `
            -Headers @{ "X-Forge-Console" = "1" } -ContentType "application/json" -Body $body | Out-Null
        return $true
    } catch { return $false }
}

function Start-ForgeConsole {
    if (Get-ConsoleStatus) { return $true }
    $node = Resolve-NodeExe
    if (-not $node) {
        $script:tray.ShowBalloonTip(5000, "Forge", "Node.js isn't installed, so the Console can't start.", [System.Windows.Forms.ToolTipIcon]::Warning)
        return $false
    }
    $env:FORGE_CONSOLE_PORT = "$port"
    # Hidden window: node and every git call it makes share it, so nothing flashes.
    Start-Process -FilePath $node -ArgumentList @("`"$server`"") -WorkingDirectory (Split-Path $server -Parent) -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 250
        if (Get-ConsoleStatus) { return $true }
    }
    $script:tray.ShowBalloonTip(5000, "Forge", "The Console didn't start. Run forge-console in PowerShell to see why.", [System.Windows.Forms.ToolTipIcon]::Warning)
    return $false
}

function Stop-ForgeConsole {
    if (-not (Get-ConsoleStatus)) { return }
    Invoke-ConsolePost "/api/console/stop" | Out-Null
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 250
        if (-not (Get-ConsoleStatus)) { return }
    }
}

function Open-ForgeConsole {
    if (Start-ForgeConsole) { try { Start-Process "$base/" | Out-Null } catch { } }
}

# --- Tray icon and menu ---------------------------------------------------------
$tray = New-Object System.Windows.Forms.NotifyIcon
$script:tray = $tray
if (Test-Path -LiteralPath $iconPath) { $tray.Icon = New-Object System.Drawing.Icon($iconPath) }
else { $tray.Icon = [System.Drawing.SystemIcons]::Application }
$tray.Text = "Forge"
$tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$itemOpen    = $menu.Items.Add("Open Forge Console")
$itemOpen.Font = New-Object System.Drawing.Font($itemOpen.Font, [System.Drawing.FontStyle]::Bold)
$itemState   = $menu.Items.Add("Forge is starting...")
$itemState.Enabled = $false
$menu.Items.Add("-") | Out-Null
$itemPause   = $menu.Items.Add("Pause background checks")
$itemStart   = $menu.Items.Add("Start the Console")
$itemStop    = $menu.Items.Add("Stop the Console")
$itemRestart = $menu.Items.Add("Restart the Console")
$menu.Items.Add("-") | Out-Null
$itemSettings = New-Object System.Windows.Forms.ToolStripMenuItem("Settings")
$itemAuto     = New-Object System.Windows.Forms.ToolStripMenuItem("Start Forge when Windows starts")
$itemOpenAt   = New-Object System.Windows.Forms.ToolStripMenuItem("Open the Console when Forge starts")
$itemSettings.DropDownItems.Add($itemAuto) | Out-Null
$itemSettings.DropDownItems.Add($itemOpenAt) | Out-Null
$menu.Items.Add($itemSettings) | Out-Null
$menu.Items.Add("-") | Out-Null
$itemQuit    = $menu.Items.Add("Quit Forge")
$tray.ContextMenuStrip = $menu

$script:state = $null
function Update-TrayState {
    $s = Get-ConsoleStatus
    $script:state = $s
    if (-not $s) {
        $itemState.Text = "Console stopped"
        $tray.Text = "Forge: Console stopped"
    } elseif ($s.paused) {
        $itemState.Text = "Paused - Forge $($s.version)"
        $tray.Text = "Forge: paused"
    } else {
        $itemState.Text = "Running - Forge $($s.version)"
        $tray.Text = "Forge: running"
    }
    $itemStart.Enabled   = -not $s
    $itemStop.Enabled    = [bool]$s
    $itemRestart.Enabled = [bool]$s
    $itemPause.Enabled   = [bool]$s
    $itemPause.Text = if ($s -and $s.paused) { "Resume background checks" } else { "Pause background checks" }
    $itemAuto.Checked   = Test-Autostart
    $itemOpenAt.Checked = (Read-TraySettings).openAtStart
}

$menu.add_Opening({ Update-TrayState })
$tray.add_MouseClick({ param($s, $e) if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-ForgeConsole } })
$itemOpen.add_Click({ Open-ForgeConsole })
$itemStart.add_Click({ Start-ForgeConsole | Out-Null; Update-TrayState })
$itemStop.add_Click({ Stop-ForgeConsole; Update-TrayState })
$itemRestart.add_Click({ Stop-ForgeConsole; Start-ForgeConsole | Out-Null; Update-TrayState })
$itemPause.add_Click({
    $paused = $script:state -and $script:state.paused
    $body = if ($paused) { '{"paused":false}' } else { '{"paused":true}' }
    if (-not (Invoke-ConsolePost "/api/console/pause" $body)) {
        $tray.ShowBalloonTip(4000, "Forge", "This Console is too old to pause. Update Forge first.", [System.Windows.Forms.ToolTipIcon]::Info)
    }
    Update-TrayState
})
$itemAuto.add_Click({ Set-Autostart (-not (Test-Autostart)); Update-TrayState })
$itemOpenAt.add_Click({ $s = Read-TraySettings; $s.openAtStart = -not $s.openAtStart; Save-TraySettings $s; Update-TrayState })
$itemQuit.add_Click({
    Stop-ForgeConsole
    $tray.Visible = $false
    [System.Windows.Forms.Application]::Exit()
})

# Keep the tooltip honest (an update restarts the Console on its own).
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 15000
$timer.add_Tick({ Update-TrayState })
$timer.Start()

# --- Go -------------------------------------------------------------------------
$up = Start-ForgeConsole
Update-TrayState
if ($up -and ($Open -or ($AtLogon -and (Read-TraySettings).openAtStart))) {
    try { Start-Process "$base/" | Out-Null } catch { }
}

try {
    [System.Windows.Forms.Application]::Run()
} finally {
    $timer.Stop()
    $tray.Visible = $false
    $tray.Dispose()
    $mutex.ReleaseMutex()
}
