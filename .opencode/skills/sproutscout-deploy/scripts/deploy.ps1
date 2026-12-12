#Requires -Version 5.1
<#
.SYNOPSIS
  Build, recreate, and byte-verify the SproutScout deployment.

.DESCRIPTION
  Canonical deploy from the repo root:
    1. Preflight (docker CLI, sproutscout-data volume, GEMINI_API_KEY in .env).
    2. If seasonbed-planner-sproutscout-1 exists but compose cannot see it
       (plain docker run container, or a compose container with incomplete
       labels), stop and remove it (named volume sproutscout-data is
       preserved). Otherwise compose plans a fresh create and hits a name
       conflict.
    3. docker compose up -d --build (rebuild image, recreate container).
       Retries once after removing the container on failure.
    4. Wait for container health.
    5. Verify served public/garden-planner.html matches the repo file (SHA256)
       and smoke-test the app + assistant API routes.

  Run from anywhere; the repo root is auto-detected from this script's location.
.PARAMETER HealthTimeoutSec
  Seconds to wait for the container to become healthy. Default 120.
.PARAMETER SkipVerify
  Skip served-bytes verification (not recommended).
.EXAMPLE
  pwsh -NoProfile -File .opencode\skills\sproutscout-deploy\scripts\deploy.ps1
#>
param(
    [int]$HealthTimeoutSec = 120,
    [switch]$SkipVerify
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

$RepoRoot = Find-RepoRoot
Set-Location $RepoRoot
Write-Host "Repo root: $RepoRoot"

# --- Preflight ---
docker version --format '{{.Server.Version}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker CLI not available (docker version failed).' }

docker volume inspect sproutscout-data --format '{{.Name}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Named volume sproutscout-data not found — refusing to proceed (would cause data loss).' }

if (-not (Select-String -Path '.env' -Pattern '^GEMINI_API_KEY=' -Quiet)) {
    throw 'GEMINI_API_KEY missing from .env (AI assistant will not work).'
}

# --- Orphan container handling ---
# compose only recreates containers it can see (full compose labels). If a
# container with this name exists but compose cannot see it (plain docker run,
# or incomplete labels), compose plans a fresh create and hits a name conflict.
docker inspect seasonbed-planner-sproutscout-1 --format '{{.Id}}' 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) {
    $composeId = (docker compose ps -a -q sproutscout 2>$null)
    if ([string]::IsNullOrWhiteSpace($composeId)) {
        Write-Host 'Orphan container detected (compose cannot manage it) — stopping and removing it (volume sproutscout-data is preserved)...'
        docker stop seasonbed-planner-sproutscout-1 | Out-Null
        docker rm seasonbed-planner-sproutscout-1 | Out-Null
    }
}

# --- Build + recreate ---
Write-Host 'Building sproutscout:latest and recreating container...'
docker compose up -d --build
if ($LASTEXITCODE -ne 0) {
    Write-Host 'compose up failed — retrying once after removing the container...'
    docker stop seasonbed-planner-sproutscout-1 2>$null | Out-Null
    docker rm seasonbed-planner-sproutscout-1 2>$null | Out-Null
    docker compose up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'docker compose up -d --build failed (even after retry)' }
}

# --- Wait for health ---
Write-Host "Waiting up to ${HealthTimeoutSec}s for container health..."
$deadline = (Get-Date).AddSeconds($HealthTimeoutSec)
do {
    Start-Sleep -Seconds 2
    $health = docker inspect seasonbed-planner-sproutscout-1 --format '{{.State.Health.Status}}' 2>$null
} while ((Get-Date) -lt $deadline)
if ($health -ne 'healthy') { throw "Container not healthy after ${HealthTimeoutSec}s (status: $health)" }
Write-Host 'Container healthy.'

# --- Verify served bytes ---
if (-not $SkipVerify) {
    & (Join-Path $PSScriptRoot 'verify.ps1') -RepoRoot $RepoRoot
    if ($LASTEXITCODE -ne 0) { throw 'Verification failed — served content does not match the repo.' }
}