# forge-uninstall.ps1: remove Forge from this Windows account.
#
# Removes: the Forge commands in your PowerShell profile, the FORGE_DIR setting, the Console
# shortcuts and autostart, the memory background task, and the Claude Code forge-projects skill.
# Moves (doesn't delete) the Forge install folder to %USERPROFILE%\.forge-uninstalled-<date>,
# so your settings and your own Charter can come back.
# Keeps: your projects, your saved memories, any API keys in your profile.
#
#   irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-uninstall.ps1 | iex
#   forge-uninstall -Yes      (no question)
param([switch]$Yes)

$forgeDir = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
$isForge = Test-Path (Join-Path $forgeDir "forge-global\.cursor\rules\000-charter.mdc")

Write-Host ""
Write-Host "Forge uninstall" -ForegroundColor Cyan
Write-Host "---------------"
if ($isForge) { Write-Host "  Forge install: $forgeDir" } else { Write-Host "  No Forge install at $forgeDir (cleaning up the rest anyway)" }
Write-Host "  Keeps your projects, your saved memories and your API keys."
if (-not $Yes) {
    $a = Read-Host "Remove Forge from this computer? [y/N]"
    if ($a -notmatch "^[yY]") { Write-Host "Nothing changed."; return }
}
function Done($m) { Write-Host "  [OK] $m" -ForegroundColor Green }
function Note($m) { Write-Host "  [->] $m" -ForegroundColor Yellow }

# 1. Tray icon and Console: stop them if they're running from this install
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*forge-tray.ps1*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Done "Closed the Forge tray icon" }
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*forge-global*console*server.mjs*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Done "Stopped the Console" }

# 2. Shortcuts and autostart
$lnks = @(
    (Join-Path ([Environment]::GetFolderPath("Desktop")) "Forge Console.lnk"),
    (Join-Path ([Environment]::GetFolderPath("StartMenu")) "Programs\Forge Console.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Startup")) "Forge Console.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Startup")) "Forge.lnk")
)
foreach ($l in $lnks) { if (Test-Path -LiteralPath $l) { Remove-Item -LiteralPath $l -Force; Done "Removed $l" } }

# 3. Memory background task (the memory program and your memories stay)
if (Get-ScheduledTask -TaskName "ForgeAgentMemory" -ErrorAction SilentlyContinue) {
    try { Unregister-ScheduledTask -TaskName "ForgeAgentMemory" -Confirm:$false -ErrorAction Stop; Done "Removed the memory startup task" }
    catch { Note "The memory startup task was made as Administrator. Run this again in an Administrator PowerShell to remove it (harmless to leave)." }
}

# 4. PowerShell profile: the Forge block and the GitHub-token line
if (Test-Path $PROFILE) {
    $lines = Get-Content $PROFILE
    $out = New-Object System.Collections.Generic.List[string]
    $inBlock = $false; $removed = 0
    foreach ($ln in $lines) {
        if ($ln -match '^# --- Forge -+$') { $inBlock = $true; $removed++; continue }
        if ($inBlock) { $removed++; if ($ln -match '^# -+$') { $inBlock = $false }; continue }
        if ($ln -match 'forge: github token from gh' -or $ln -match 'forge-global\\scripts\\windows\\forge-') { $removed++; continue }
        $out.Add($ln)
    }
    if ($removed) {
        Copy-Item $PROFILE "$PROFILE.before-forge-uninstall" -Force
        Set-Content -Path $PROFILE -Value $out
        Done "Removed Forge from your PowerShell profile (backup: $PROFILE.before-forge-uninstall)"
    }
}

# 5. FORGE_DIR setting
if ([Environment]::GetEnvironmentVariable("FORGE_DIR", "User")) {
    [Environment]::SetEnvironmentVariable("FORGE_DIR", $null, "User"); Done "Removed the FORGE_DIR setting"
}
Remove-Item Env:FORGE_DIR -ErrorAction SilentlyContinue

# 6. Claude Code skill (a link into Forge; removing the link never touches Forge's copy)
$skill = Join-Path $env:USERPROFILE ".claude\skills\forge-projects"
if (Test-Path -LiteralPath $skill) {
    $it = Get-Item -LiteralPath $skill -Force
    if ($it.LinkType) { cmd /c rmdir "`"$skill`"" | Out-Null } else { Remove-Item -LiteralPath $skill -Recurse -Force }
    Done "Removed the forge-projects skill from Claude Code"
}

# 7. Move the install aside (only a real Forge install, never anything else)
if ($isForge) {
    $dest = Join-Path $env:USERPROFILE (".forge-uninstalled-" + (Get-Date -Format "yyyyMMdd-HHmm"))
    try {
        Move-Item -LiteralPath $forgeDir -Destination $dest -ErrorAction Stop
        Done "Moved $forgeDir to $dest"
    } catch {
        Note "Couldn't move $forgeDir (a program may be using it). Close Cursor, Claude Code and the Console, then run this again."
    }
}

Write-Host ""
Write-Host "Forge is removed. Open a new PowerShell window before installing again." -ForegroundColor Cyan
Write-Host "Your projects still have Forge's files; adding them to Forge again reconnects them."
if ($isForge) { Write-Host "Your old settings and Charter are in $dest. Delete that folder when you don't need it." }
