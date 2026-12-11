# forge-shell-hook.ps1
# Auto-init Forge when you cd into any git project on Windows.
# Dot-sourced from your PowerShell profile -- do not run directly.

if (-not $env:FORGE_DIR) {
    $env:FORGE_DIR = Join-Path $env:USERPROFILE ".forge"
}

function global:Invoke-ForgeAutoInit {
    $here = (Get-Location).Path

    if (-not (Test-Path (Join-Path $here ".git"))) { return }
    if (Test-Path (Join-Path $here ".cursor\agents")) { return }
    if ($here -eq $env:FORGE_DIR) { return }

    Write-Host ""
    Write-Host "Forge: new project detected -- auto-initializing..." -ForegroundColor Cyan

    $initScript = Join-Path $env:FORGE_DIR "forge-global\scripts\windows\forge-init.ps1"
    if (Test-Path $initScript) {
        & $initScript -Existing -Silent
    } else {
        Write-Host "  forge-init.ps1 not found at $initScript" -ForegroundColor Red
    }
}

function global:Set-Location {
    param(
        [Parameter(Position = 0, ValueFromPipeline = $true, ValueFromPipelineByPropertyName = $true)]
        [string]$Path,
        [switch]$PassThru
    )
    if ($Path) {
        Microsoft.PowerShell.Management\Set-Location -Path $Path
    } else {
        Microsoft.PowerShell.Management\Set-Location -Path $HOME
    }
    Invoke-ForgeAutoInit
}

function global:Push-Location {
    Microsoft.PowerShell.Management\Push-Location @args
    Invoke-ForgeAutoInit
}

function global:Pop-Location {
    Microsoft.PowerShell.Management\Pop-Location @args
    Invoke-ForgeAutoInit
}
