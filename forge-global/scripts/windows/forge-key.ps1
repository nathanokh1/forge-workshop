# forge-key.ps1: save one API key for Forge. Opened by the Console's Connections > Keys.
# Typing is hidden. Saves it as a Windows setting for your account (so Cursor and Claude Code
# see it), and updates your PowerShell profile if an older Forge setup put the key there.
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("ANTHROPIC_API_KEY", "CURSOR_API_KEY", "BRAVE_API_KEY", "LINEAR_API_KEY")]
    [string]$Name
)
$labels = @{ ANTHROPIC_API_KEY = "Anthropic (Claude)"; CURSOR_API_KEY = "Cursor"; BRAVE_API_KEY = "Brave Search"; LINEAR_API_KEY = "Linear" }
$Host.UI.RawUI.WindowTitle = "Forge: add your " + $labels[$Name] + " key"

Write-Host ""
Write-Host ("  Forge: add your " + $labels[$Name] + " key") -ForegroundColor Cyan
Write-Host ""
Write-Host "  Paste the key and press Enter. It won't show while you paste."
Write-Host "  Press Enter on an empty line to cancel."
Write-Host ""
$sec = Read-Host -AsSecureString "  Key"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }

if (-not $key) {
    Write-Host ""; Write-Host "  Cancelled. Nothing changed." -ForegroundColor Yellow
    Start-Sleep -Seconds 2; exit 0
}

[Environment]::SetEnvironmentVariable($Name, $key, "User")

# An older Forge setup may set this key in a PowerShell profile, which would win over the
# setting above in PowerShell windows. Update that line in place if it's there.
$quoted = "'" + $key.Replace("'", "''") + "'"
$profiles = @($PROFILE, ($PROFILE -replace "\\WindowsPowerShell\\", "\PowerShell\")) | Select-Object -Unique
foreach ($pf in $profiles) {
    if (-not (Test-Path $pf)) { continue }
    $text = Get-Content $pf -Raw
    $pattern = "(?m)^\s*\`$env:" + $Name + "\s*=.*$"
    if ($text -match $pattern) {
        [IO.File]::WriteAllText($pf, ([regex]::Replace($text, $pattern, { "`$env:$Name = $quoted" })))
    }
}
$key = $null

# Remember when (never what), so the Console can remind you to rotate it.
$configTool = Join-Path $PSScriptRoot "..\..\bin\forge-config.mjs"
try {
    & node $configTool set "keys.$Name.savedAt" ((Get-Date).ToUniversalTime().ToString("o")) 2>$null
    & node $configTool set "keys.$Name.snoozedUntil" "" 2>$null
} catch { }

Write-Host ""
Write-Host "  Saved." -ForegroundColor Green
Write-Host "  Restart Cursor or Claude Code so they pick it up, then press Refresh in the Console."
Write-Host ""
Read-Host "  Press Enter to close" | Out-Null
