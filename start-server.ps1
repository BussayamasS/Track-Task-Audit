param([string]$RepoPath = $PSScriptRoot)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath $RepoPath).Path
$marker = Join-Path $repo '.track-task-release.json'
if (!(Test-Path -LiteralPath $marker)) { throw 'No verified release. Run update-server.ps1 first.' }
$release = Get-Content -Raw -LiteralPath $marker | ConvertFrom-Json
if (!(Test-Path -LiteralPath (Join-Path $release.releaseDir '.next/BUILD_ID'))) { throw 'Verified build missing. Run update-server.ps1.' }
if (!(Test-Path -LiteralPath $release.dataDir)) { throw 'Live data directory missing. Check the configured path.' }
if (Get-NetTCPConnection -LocalPort 8093 -State Listen -ErrorAction SilentlyContinue) { throw 'Port 8093 is already in use.' }
$env:TRACK_TASK_DATA = $release.dataDir
$env:TRACK_TASK_REPO_ROOT = $release.repoRoot
Set-Location -LiteralPath $release.releaseDir
Write-Host "Starting Track Task release $($release.revision) on port 8093"
npm.cmd run start
if ($LASTEXITCODE -ne 0) { throw 'Server exited with an error.' }
