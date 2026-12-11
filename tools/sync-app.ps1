param(
  [switch]$Android,
  [switch]$Windows
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root "app"
$targets = @()
if ($Android -or (-not $Android -and -not $Windows)) { $targets += Join-Path $root "android-kotlin\app\src\main\assets\app" }
if ($Windows -or (-not $Android -and -not $Windows)) { $targets += Join-Path $root "windows-shell\app" }

foreach ($t in $targets) {
  if (Test-Path $t) { Remove-Item -Recurse -Force $t }
  New-Item -ItemType Directory -Force -Path $t | Out-Null
  Copy-Item -Recurse -Force (Join-Path $app "*") $t
  Write-Host "Synced: $t"
}
