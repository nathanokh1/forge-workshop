# forge-update.ps1: move Forge to the newest tagged release (shows what's new, asks first).
#   forge-update            update
#   forge-update -Yes       update without asking
#   forge-update -Version   print the installed version
param([switch]$Yes, [switch]$Version)

$forgeGlobal = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$release = Join-Path $forgeGlobal "bin\forge-release.mjs"
if ($Version) { & node $release --version; exit $LASTEXITCODE }
if ($Yes) { & node $release update --yes } else { & node $release update }
exit $LASTEXITCODE
