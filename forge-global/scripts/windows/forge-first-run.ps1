# forge-first-run.ps1
# First-time setup for Forge on Windows. Two questions: your name and your
# projects folder. Both go into your Forge config. Keys are optional extras.
#
# Run automatically after forge-machine-setup.ps1, or manually any time:
#   forge-first-run
#   forge-first-run --reconfigure   (re-ask even if already set)

param([switch]$Reconfigure)

$ErrorActionPreference = "Stop"

$FORGE_DIR = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }

# --- Helpers -----------------------------------------------------------------

function Write-Header {
    Write-Host ""
    Write-Host "=============================================" -ForegroundColor Cyan
    Write-Host "  Forge - First Run Setup" -ForegroundColor Cyan
    Write-Host "=============================================" -ForegroundColor Cyan
    Write-Host ""
}

function Ask-Value {
    param(
        [string]$Label,
        [string]$Description,
        [string[]]$HowToGet,
        [string]$Default,
        [string]$CurrentValue,
        [switch]$Secret,
        [switch]$Optional
    )

    # Skip if already set and not reconfiguring
    if (-not $Reconfigure -and $CurrentValue -and $CurrentValue -ne "") {
        Write-Host "[OK] $Label already set" -ForegroundColor Green
        return $CurrentValue
    }

    Write-Host "--- $Label ---" -ForegroundColor Yellow
    Write-Host "    $Description"
    if ($HowToGet -and $HowToGet.Count -gt 0) {
        if ($HowToGet.Count -eq 1) {
            Write-Host "    Get it: $($HowToGet[0])" -ForegroundColor DarkCyan
        } else {
            foreach ($line in $HowToGet) {
                Write-Host "    $line" -ForegroundColor DarkCyan
            }
        }
    }
    if ($Optional) { Write-Host "    (optional - press Enter to skip)" -ForegroundColor DarkGray }
    if ($Default)  { Write-Host "    Default: $Default" -ForegroundColor DarkGray }
    Write-Host ""

    if ($Secret) {
        $input = Read-Host "    Enter value"
    } else {
        $prompt = if ($Default) { "    Enter value (Enter = use default)" } else { "    Enter value" }
        $input  = Read-Host $prompt
    }

    if (-not $input -or $input.Trim() -eq "") {
        if ($Default) {
            Write-Host "    Using default: $Default" -ForegroundColor DarkGray
            return $Default
        }
        if ($Optional) {
            Write-Host "    Skipped." -ForegroundColor DarkGray
            return ""
        }
        Write-Host "    [WARNING] No value entered. You can run forge-first-run later to set this." -ForegroundColor Yellow
        return ""
    }

    return $input.Trim()
}

function Set-ProfileValue {
    param([string]$Key, [string]$Value, [string]$ProfilePath)

    $escapedValue = $Value -replace "'", "''"
    $newLine = "`$env:$Key = '$escapedValue'"
    $pattern = "^\s*#?\s*\`$env:$Key\s*="

    $content = Get-Content $ProfilePath -Raw -ErrorAction SilentlyContinue
    if (-not $content) { $content = "" }

    if ($content -match "(?m)$pattern") {
        # Replace existing line (commented or not)
        $content = $content -replace "(?m).*$pattern.*", $newLine
        Set-Content -Path $ProfilePath -Value $content -NoNewline
    } else {
        # Append new line
        Add-Content -Path $ProfilePath -Value $newLine
    }
}

# --- Ensure profile exists ---------------------------------------------------

$profileDir = Split-Path $PROFILE -Parent
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
if (-not (Test-Path $PROFILE)) { New-Item -ItemType File -Path $PROFILE | Out-Null }

# --- Current values -----------------------------------------------------------

$configTool = Join-Path $FORGE_DIR "forge-global\bin\forge-config.mjs"
function Get-ForgeConfig([string]$Key) { (& node $configTool get $Key 2>$null | Out-String).Trim() }
function Set-ForgeConfig([string]$Key, [string]$Value) { & node $configTool set $Key $Value | Out-Null }

$currentName = Get-ForgeConfig "approver"
$currentProjectsPath = Get-ForgeConfig "projectsPath"
if (-not $currentProjectsPath) { $currentProjectsPath = $env:YOUR_PROJECTS_PATH }

Write-Header
Write-Host "Two quick questions and you're done. Run 'forge-first-run -Reconfigure' to change them later." -ForegroundColor White
Write-Host ""

# --- 1. Your name -------------------------------------------------------------

Write-Host "1 of 2 - Your name" -ForegroundColor White
# Suggest a real name: your git name, then the account's full name, then the login name.
$suggestedName = ""
try { $suggestedName = (& git config --global user.name 2>$null | Out-String).Trim() } catch { }
if (-not $suggestedName) {
    try { $suggestedName = ([adsi]("WinNT://$env:USERDOMAIN/$env:USERNAME,user")).FullName } catch { }
}
if (-not $suggestedName) { $suggestedName = $env:USERNAME }
$approver = Ask-Value `
    -Label        "Your name" `
    -Description  "You're the Approver. Forge's agents ask you before anything risky, and your name goes on your own Charter." `
    -Default      $suggestedName `
    -CurrentValue $currentName

# --- 2. Projects folder -------------------------------------------------------

Write-Host ""
Write-Host "2 of 2 - Your projects folder" -ForegroundColor White
$suggestedPath = $null
foreach ($c in @((Join-Path $env:USERPROFILE "Projects"), "C:\Projects", (Join-Path $env:USERPROFILE "Documents\Projects"), (Join-Path $env:USERPROFILE "source\repos"))) {
    if (Test-Path $c) { $suggestedPath = $c; break }
}
if (-not $suggestedPath) { $suggestedPath = Join-Path $env:USERPROFILE "Projects" }

$projectsPath = Ask-Value `
    -Label        "Projects folder" `
    -Description  "The folder that holds your code projects. The Console lists what's in it so you can add projects to Forge." `
    -Default      $suggestedPath `
    -CurrentValue $currentProjectsPath

if ($projectsPath -and -not (Test-Path $projectsPath)) {
    New-Item -ItemType Directory -Force -Path $projectsPath | Out-Null
    Write-Host "    Created $projectsPath" -ForegroundColor DarkGray
}

if ($approver) { Set-ForgeConfig "approver" $approver }
if ($projectsPath) {
    Set-ForgeConfig "projectsPath" $projectsPath
    $env:YOUR_PROJECTS_PATH = $projectsPath
    $profileDir = Split-Path $PROFILE -Parent
    New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
    if (-not (Test-Path $PROFILE)) { New-Item -ItemType File -Path $PROFILE | Out-Null }
    Set-ProfileValue -Key "YOUR_PROJECTS_PATH" -Value $projectsPath -ProfilePath $PROFILE
}

& node (Join-Path $FORGE_DIR "forge-global\bin\forge-mcp.mjs") 2>$null

# Your own Charter additions file gets your name (only if it still has the placeholder).
$myCharter = Join-Path $FORGE_DIR "forge-global\.cursor\rules\001-my-charter.mdc"
if ($approver -and (Test-Path $myCharter)) {
    $text = Get-Content $myCharter -Raw
    if ($text -match "Approver: \(your name\)") {
        [IO.File]::WriteAllText($myCharter, ($text -replace "Approver: \(your name\)", "Approver: $approver"))
    }
}

# --- Accounts -------------------------------------------------------------------
# GitHub (recommended), Linear (optional), and an AI coding tool. Each can be skipped
# and connected later from the Console: Connections.

Write-Host ""
Write-Host "Accounts" -ForegroundColor White
Write-Host "  Forge connects to a few accounts. Skip any of them; you can connect later in the Console (Connections)." -ForegroundColor DarkGray

# GitHub
Write-Host ""
Write-Host "  GitHub (recommended): agents open pull requests for you, and you can add projects from your repos." -ForegroundColor White
if (-not (Get-Command gh -ErrorAction SilentlyContinue) -and (Get-Command winget -ErrorAction SilentlyContinue)) {
    $ans = Read-Host "    Install the GitHub tool (gh)? It's how Forge signs in without copying tokens. [Y/n]"
    if ($ans -notmatch "^[nN]") {
        winget install --id GitHub.cli -e --source winget --accept-source-agreements --accept-package-agreements --silent
        $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    }
}
if (Get-Command gh -ErrorAction SilentlyContinue) {
    & gh auth status 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "    [OK] Signed in to GitHub" -ForegroundColor Green
    } else {
        $ans = Read-Host "    Do you have a GitHub account? [y = sign in now / n = I need one / s = skip]"
        if ($ans -match "^[yY]") {
            Write-Host "    Your browser opens. Approve Forge there, then come back here." -ForegroundColor DarkGray
            & gh auth login --web --git-protocol https
        } elseif ($ans -match "^[nN]") {
            Write-Host "    Opening github.com/signup. It's free. Sign in later from the Console: Connections, then Sign in." -ForegroundColor DarkGray
            Start-Process "https://github.com/signup"
        }
    }
    # GitHub token for the GitHub MCP comes from gh at shell start, never stored in a file.
    $ghLine = 'if (-not $env:GITHUB_TOKEN -and (Get-Command gh -ErrorAction SilentlyContinue)) { $env:GITHUB_TOKEN = (gh auth token 2>$null) }  # forge: github token from gh'
    if (-not (Select-String -Path $PROFILE -SimpleMatch "forge: github token from gh" -Quiet -ErrorAction SilentlyContinue)) {
        Add-Content -Path $PROFILE -Value $ghLine
    }
} else {
    Write-Host "    Skipped. Get the GitHub tool later from https://cli.github.com" -ForegroundColor DarkGray
}

# Linear
Write-Host ""
Write-Host "  Linear (optional): use it as your project board. Without it, each project has a simple local board." -ForegroundColor White
if ((Get-ForgeConfig "linear.enabled") -eq "true") {
    Write-Host "    [OK] Linear is on" -ForegroundColor Green
} else {
    $ans = Read-Host "    Do you already use Linear for planning? Most people can skip this. [y/N]"
    if ($ans -match "^[yY]") {
        Set-ForgeConfig "linear.enabled" "true"
        & node (Join-Path $FORGE_DIR "forge-global\bin\forge-mcp.mjs") 2>$null
        Write-Host "    [OK] Linear is on. Your agent signs you in the first time it uses Linear." -ForegroundColor Green
    }
}

# AI coding tool
Write-Host ""
$tools = @()
if (Get-Command cursor -ErrorAction SilentlyContinue) { $tools += "Cursor" }
if (Get-Command claude -ErrorAction SilentlyContinue) { $tools += "Claude Code" }
if ($tools.Count) {
    Write-Host ("  [OK] AI coding tool found: " + ($tools -join ", ")) -ForegroundColor Green
} else {
    Write-Host "  AI coding tool: you'll work in Cursor (https://cursor.com) or Claude Code (https://claude.com/claude-code)." -ForegroundColor White
    Write-Host "    Neither was found on this computer yet. Install one whenever you're ready; Forge is already set up for both." -ForegroundColor DarkGray
}

# --- Optional: keys for extras --------------------------------------------------

$anthropicKey = ""; $cursorKey = ""; $braveKey = ""
if ($Reconfigure -or -not ($env:ANTHROPIC_API_KEY -or $env:CURSOR_API_KEY -or $env:BRAVE_API_KEY)) {
    Write-Host ""
    Write-Host "Forge works without any keys. Keys only turn on extras. You can also add them later in the Console: Connections, Keys." -ForegroundColor DarkGray
    $ans = Read-Host "Add optional keys now? [y/N]"
    if ($ans -match "^[yY]") {
        $cursorKey = Ask-Value -Label "Cursor API key" -Description "Lets Forge start Cursor agents on its own." -HowToGet "cursor.com/settings, API Keys" -CurrentValue $env:CURSOR_API_KEY -Secret -Optional
        $anthropicKey = Ask-Value -Label "Anthropic API key" -Description "Lets Forge start Claude agents on its own." -HowToGet "console.anthropic.com, API Keys" -CurrentValue $env:ANTHROPIC_API_KEY -Secret -Optional
        $braveKey = Ask-Value -Label "Brave Search key" -Description "Web search for the Researcher agent. Free tier available." -HowToGet "api.search.brave.com" -CurrentValue $env:BRAVE_API_KEY -Secret -Optional
        foreach ($pair in @(@("CURSOR_API_KEY", $cursorKey), @("ANTHROPIC_API_KEY", $anthropicKey), @("BRAVE_API_KEY", $braveKey))) {
            if ($pair[1]) {
                Set-ProfileValue -Key $pair[0] -Value $pair[1] -ProfilePath $PROFILE
                Set-Item -Path ("env:" + $pair[0]) -Value $pair[1]
            }
        }
    }
}

# --- Done ---------------------------------------------------------------------

Write-Host ""
Write-Host "=============================================" -ForegroundColor Green
Write-Host "  Forge is set up" -ForegroundColor Green
Write-Host "=============================================" -ForegroundColor Green
Write-Host "  Approver        : $approver"
Write-Host "  Projects folder : $projectsPath"
Write-Host ""
Write-Host "Next: open the Console (forge-console) and press Add to Forge on a project." -ForegroundColor Cyan
Write-Host ""
