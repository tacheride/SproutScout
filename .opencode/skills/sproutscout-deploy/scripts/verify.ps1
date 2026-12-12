#Requires -Version 5.1
<#
.SYNOPSIS
  Verify the running SproutScout container serves the current repo file.

.DESCRIPTION
  Fetches public/garden-planner.html over HTTP, compares its SHA256 against the
  repo file, and reports container health and the app-build meta value.
  Exit code 0 = match, 1 = mismatch or error.

  Run from anywhere; the repo root is auto-detected (or pass -RepoRoot).
.PARAMETER RepoRoot
  Repo root (default: auto-detected from this script's location).
.PARAMETER Url
  URL to fetch. Default http://127.0.0.1:3000/garden-planner.html.
.EXAMPLE
  pwsh -NoProfile -File .opencode\skills\sproutscout-deploy\scripts\verify.ps1
#>
param(
    [string]$RepoRoot = '',
    [string]$Url = 'http://127.0.0.1:3000/garden-planner.html'
)

$ErrorActionPreference = 'Stop'

function Find-RepoRoot {
    $dir = $PSScriptRoot
    for ($i = 0; $i -lt 6; $i++) {
        if (Test-Path (Join-Path $dir 'public\garden-planner.html')) { return $dir }
        $dir = Split-Path $dir -Parent
    }
    throw 'Repo root not found (no public\garden-planner.html above this script)'
}

if (-not $RepoRoot) { $RepoRoot = Find-RepoRoot }
Set-Location $RepoRoot

$htmlPath = 'public\garden-planner.html'
$repoHash = (Get-FileHash $htmlPath -Algorithm SHA256).Hash

Write-Host "Repo:    $repoHash  ($htmlPath)"

docker inspect seasonbed-planner-sproutscout-1 --format '{{.State.Health.Status}}' 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) {
    $health = docker inspect seasonbed-planner-sproutscout-1 --format '{{.State.Health.Status}}'
    Write-Host "Health:  $health"
} else {
    Write-Host 'Health:  container not found'
}

# DownloadData returns the exact bytes as served (no re-encoding), so the
# hash is comparable byte-for-byte with the repo file.
$servedBytes = (New-Object System.Net.WebClient).DownloadData($Url)
$servedHash = (Get-FileHash -InputStream ([System.IO.MemoryStream]::new($servedBytes)) -Algorithm SHA256).Hash
Write-Host "Served:  $servedHash  ($Url)"

if ($repoHash -eq $servedHash) {
    Write-Host 'RESULT:   MATCH — served bytes identical to repo'
    exit 0
}
else {
    Write-Host 'RESULT:   MISMATCH — stale image? (rebuild + recreate, see deploy.ps1)'
    exit 1
}