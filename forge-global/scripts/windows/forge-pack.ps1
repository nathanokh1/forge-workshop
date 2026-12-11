# forge-pack.ps1
# Forge pack manager for Windows.
# Usage:
#   forge list                        -- list all available packs
#   forge install tech/web-app        -- install a built-in pack
#   forge install username/repo       -- install a community pack from GitHub
#   forge install username/repo@v1.2  -- install a specific version
#   forge remove tech/web-app         -- remove a pack from current project
#   forge packs                       -- show installed packs in current project

param(
    [Parameter(Position=0)][string]$Command = "list",
    [Parameter(Position=1)][string]$PackArg = ""
)

$ErrorActionPreference = "Stop"

$FORGE_DIR   = if ($env:FORGE_DIR) { $env:FORGE_DIR } else { Join-Path $env:USERPROFILE ".forge" }
$PACKS_DIR   = Join-Path $FORGE_DIR "forge-global\packs"
$REGISTRY    = Join-Path $PACKS_DIR "packs-registry.json"
$PROJECT_DIR = Get-Location
$CURSOR_RULES = Join-Path $PROJECT_DIR ".cursor\rules"
$INSTALLED_FILE = Join-Path $PROJECT_DIR ".forge-packs.json"

# --- Helpers -----------------------------------------------------------------

function Get-Registry {
    if (-not (Test-Path $REGISTRY)) {
        Write-Host "[ERROR] Registry not found: $REGISTRY" -ForegroundColor Red
        Write-Host "        Make sure FORGE_DIR is set correctly." -ForegroundColor Red
        exit 1
    }
    return Get-Content $REGISTRY -Raw | ConvertFrom-Json
}

function Get-Installed {
    if (Test-Path $INSTALLED_FILE) {
        return Get-Content $INSTALLED_FILE -Raw | ConvertFrom-Json
    }
    return @{ packs = @{} }
}

function Save-Installed([object]$data) {
    $data | ConvertTo-Json -Depth 10 | Set-Content $INSTALLED_FILE
}

function Write-PackLine([string]$name, [string]$desc, [string]$status) {
    $statusColor = if ($status -eq "installed") { "Green" } else { "DarkGray" }
    $marker      = if ($status -eq "installed") { "[OK]    " } else { "        " }
    Write-Host "$marker" -NoNewline -ForegroundColor $statusColor
    Write-Host ("{0,-35}" -f $name) -NoNewline -ForegroundColor White
    Write-Host $desc -ForegroundColor DarkGray
}

# --- Commands ----------------------------------------------------------------

switch ($Command.ToLower()) {

    "list" {
        $registry  = Get-Registry
        $installed = Get-Installed

        Write-Host ""
        Write-Host "Forge Pack Registry" -ForegroundColor Cyan
        Write-Host ("=" * 60) -ForegroundColor DarkGray
        Write-Host "[OK] = installed in this project" -ForegroundColor DarkGray
        Write-Host ""

        $currentDomain = ""
        foreach ($key in ($registry.packs.PSObject.Properties.Name | Sort-Object)) {
            $pack   = $registry.packs.$key
            $domain = $pack.domain
            $isInstalled = $installed.packs.PSObject.Properties.Name -contains $key

            if ($domain -ne $currentDomain) {
                Write-Host "  $($domain.ToUpper())" -ForegroundColor Yellow
                $currentDomain = $domain
            }

            $status = if ($isInstalled) { "installed" } else { "available" }
            Write-PackLine "    $key" $pack.description $status
        }

        Write-Host ""
        Write-Host "Install a pack: forge install <pack-name>" -ForegroundColor DarkCyan
        Write-Host ""
    }

    "packs" {
        $installed = Get-Installed
        $packNames = $installed.packs.PSObject.Properties.Name

        Write-Host ""
        Write-Host "Installed packs in: $PROJECT_DIR" -ForegroundColor Cyan
        Write-Host ""

        if ($packNames.Count -eq 0) {
            Write-Host "  No packs installed. Run: forge install <pack-name>" -ForegroundColor DarkGray
        } else {
            foreach ($key in $packNames) {
                $p = $installed.packs.$key
                Write-Host "  [OK] $key" -ForegroundColor Green
                Write-Host "       installed: $($p.installed_at)  version: $($p.version)" -ForegroundColor DarkGray
            }
        }
        Write-Host ""
    }

    "install" {
        if (-not $PackArg) {
            Write-Host "[ERROR] Usage: forge install <pack-name>" -ForegroundColor Red
            exit 1
        }

        # Parse version tag if provided
        $packKey = $PackArg
        $pinVersion = ""
        if ($PackArg -match "^(.+)@(.+)$") {
            $packKey    = $Matches[1]
            $pinVersion = $Matches[2]
        }

        # Determine pack source: built-in or GitHub community pack
        $packPath = Join-Path $PACKS_DIR $packKey
        $isCommunity = $false

        if (-not (Test-Path $packPath)) {
            # Treat as GitHub repo (username/repo)
            if ($packKey -match "^[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+$") {
                $isCommunity = $true
                Write-Host "Fetching community pack: $packKey ..." -ForegroundColor Cyan
                $cloneTarget = Join-Path $env:TEMP "forge-pack-$($packKey -replace '/', '-')"
                git clone "https://github.com/$packKey.git" $cloneTarget 2>&1 | Out-Null
                $packPath = $cloneTarget
            } else {
                Write-Host "[ERROR] Pack not found: $packKey" -ForegroundColor Red
                Write-Host "        Run 'forge list' to see available packs." -ForegroundColor Red
                exit 1
            }
        }

        # Read pack manifest
        $manifestPath = Join-Path $packPath "forge-pack.json"
        if (-not (Test-Path $manifestPath)) {
            Write-Host "[ERROR] forge-pack.json not found in: $packPath" -ForegroundColor Red
            exit 1
        }
        $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json

        Write-Host ""
        Write-Host "Installing: $($manifest.name) v$($manifest.version)" -ForegroundColor Cyan
        Write-Host "  $($manifest.description)"
        Write-Host ""

        # Check required MCPs
        if ($manifest.mcps_required) {
            Write-Host "  Required MCPs: $($manifest.mcps_required -join ', ')" -ForegroundColor Yellow
            Write-Host "  Make sure these are configured in your mcp.json." -ForegroundColor DarkGray
        }

        # Copy rules to .cursor/rules/
        New-Item -ItemType Directory -Force -Path $CURSOR_RULES | Out-Null
        $rulesSource = Join-Path $packPath "rules"
        if (Test-Path $rulesSource) {
            Get-ChildItem $rulesSource -Filter "*.mdc" | ForEach-Object {
                $destName = "pack-$($packKey -replace '/', '-')-$($_.Name)"
                $destPath = Join-Path $CURSOR_RULES $destName
                Copy-Item $_.FullName $destPath -Force
                Write-Host "  [OK] Installed rule: $destName" -ForegroundColor Green
            }
        }

        # Copy agents to .cursor/agents/ if they exist
        $agentsSource = Join-Path $packPath "agents"
        if (Test-Path $agentsSource) {
            $agentsDest = Join-Path $PROJECT_DIR ".cursor\agents"
            New-Item -ItemType Directory -Force -Path $agentsDest | Out-Null
            Get-ChildItem $agentsSource | ForEach-Object {
                $destPath = Join-Path $agentsDest "pack-$($packKey -replace '/', '-')-$($_.Name)"
                Copy-Item $_.FullName $destPath -Force
                Write-Host "  [OK] Installed agent: $($_.Name)" -ForegroundColor Green
            }
        }

        # Record installation
        $installed = Get-Installed
        if (-not $installed.packs) { $installed | Add-Member -NotePropertyName "packs" -NotePropertyValue ([PSCustomObject]@{}) }
        $installed.packs | Add-Member -NotePropertyName $packKey -NotePropertyValue ([PSCustomObject]@{
            version      = $manifest.version
            installed_at = (Get-Date -Format "yyyy-MM-dd HH:mm")
            source       = if ($isCommunity) { "github:$packKey" } else { "forge-builtin" }
        }) -Force
        Save-Installed $installed

        Write-Host ""
        Write-Host "[OK] $packKey installed successfully." -ForegroundColor Green
        Write-Host ""
        Write-Host "Restart Cursor to activate the new agent rules." -ForegroundColor Cyan
        Write-Host ""
    }

    "remove" {
        if (-not $PackArg) {
            Write-Host "[ERROR] Usage: forge remove <pack-name>" -ForegroundColor Red
            exit 1
        }

        $installed = Get-Installed
        if (-not ($installed.packs.PSObject.Properties.Name -contains $PackArg)) {
            Write-Host "[ERROR] Pack not installed: $PackArg" -ForegroundColor Red
            exit 1
        }

        # Remove rule files
        $prefix = "pack-$($PackArg -replace '/', '-')-"
        Get-ChildItem $CURSOR_RULES -Filter "$prefix*" -ErrorAction SilentlyContinue | Remove-Item -Force
        Write-Host "  [OK] Removed rules for: $PackArg" -ForegroundColor Green

        # Remove from installed log
        $installed.packs.PSObject.Properties.Remove($PackArg)
        Save-Installed $installed

        Write-Host "[OK] $PackArg removed." -ForegroundColor Green
        Write-Host "Restart Cursor to deactivate." -ForegroundColor Cyan
    }

    default {
        Write-Host "Usage: forge <command> [pack]"
        Write-Host "  forge list                  -- show all packs"
        Write-Host "  forge packs                 -- show installed packs"
        Write-Host "  forge install tech/web-app  -- install a pack"
        Write-Host "  forge install user/repo     -- install community pack"
        Write-Host "  forge remove tech/web-app   -- remove a pack"
    }
}
