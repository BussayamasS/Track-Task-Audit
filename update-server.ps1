param(
    [string]$RepoPath = $PSScriptRoot,
    [string]$DataPath = $env:TRACK_TASK_DATA,
    [string]$ReleaseRoot = '',
    [switch]$NoStart
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath $RepoPath).Path
Set-Location -LiteralPath $repo
function Run-Native([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)" }
}
function Absolute-Path([string]$Value) {
    if (![IO.Path]::IsPathRooted($Value)) { $Value = Join-Path $repo $Value }
    return [IO.Path]::GetFullPath($Value)
}
if ((git branch --show-current).Trim() -ne 'main') { throw 'Run this from the main branch.' }
if (git status --porcelain) { throw 'The source checkout has local changes. Resolve them before updating.' }
if (Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue) { throw 'Stop the running Track Task server with Ctrl+C before updating.' }
$version = [version]((node --version).Trim().TrimStart('v'))
if ($version -lt [version]'22.13.0') { throw 'Node.js 22.13 or newer is required (Node 24 LTS recommended).' }
if (!$DataPath) {
    $existingMarker = Join-Path $repo '.track-task-release.json'
    if (Test-Path -LiteralPath $existingMarker) { $DataPath = (Get-Content -Raw -LiteralPath $existingMarker | ConvertFrom-Json).dataDir }
    else { $DataPath = Join-Path $repo 'data' }
}
$data = Absolute-Path $DataPath
if (!$ReleaseRoot) { $ReleaseRoot = Join-Path $env:LOCALAPPDATA 'TrackTask\Releases' }
$releases = Absolute-Path $ReleaseRoot
if ($releases.Contains('!')) { throw 'Choose a release path without the ! character (Webpack loader syntax).' }
if ($data.StartsWith($releases + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $data -eq $releases) { throw 'The live data directory must remain outside the release directories.' }
if ($releases.StartsWith($data + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $releases -eq $data) { throw 'Release directories must remain outside the live data directory.' }
New-Item -ItemType Directory -Force -Path $data, $releases | Out-Null

# Fetch does not change the runnable checkout. Build the exact fetched revision separately.
Run-Native 'git' @('fetch','origin','main')
$target = (git rev-parse origin/main).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Cannot identify origin/main.' }
Run-Native 'git' @('merge-base','--is-ancestor','HEAD',$target)
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$candidate = Join-Path $releases ("release-" + $target.Substring(0,12) + "-" + $stamp)
$backupRoot = Join-Path (Split-Path -Parent $releases) 'Backups'
if ($backupRoot.StartsWith($data + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $backupRoot -eq $data) { throw 'The backup directory must remain outside live data.' }
New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
$backup = Join-Path $backupRoot ("data-" + $stamp)
if (Test-Path -LiteralPath $backup) { throw 'Backup path already exists.' }
Copy-Item -LiteralPath $data -Destination $backup -Recurse
Write-Host "Data backup: $backup"

New-Item -ItemType Directory -Path $candidate | Out-Null
$archive = Join-Path $candidate 'source.zip'
Run-Native 'git' @('archive','--format=zip',"--output=$archive",$target)
Expand-Archive -LiteralPath $archive -DestinationPath $candidate
Remove-Item -LiteralPath $archive
Set-Location -LiteralPath $candidate
$originalData = $env:TRACK_TASK_DATA
$originalRoot = $env:TRACK_TASK_REPO_ROOT
try {
    $env:NEXT_TELEMETRY_DISABLED = '1'
    $env:TRACK_TASK_DATA = Join-Path $candidate 'build-test-data'
    $env:TRACK_TASK_REPO_ROOT = $repo
    Run-Native 'npm.cmd' @('ci','--no-audit','--no-fund')
    Run-Native 'npm.cmd' @('run','typecheck')
    Run-Native 'npm.cmd' @('run','verify')
    Run-Native 'node' @('scripts/check-data-migration.cjs',$backup)
    Run-Native 'npm.cmd' @('run','build')
    Run-Native 'npm.cmd' @('run','verify:http')
} finally {
    $env:TRACK_TASK_DATA = $originalData
    $env:TRACK_TASK_REPO_ROOT = $originalRoot
    Set-Location -LiteralPath $repo
}

# Activate only after all checks pass. The previous release and the data backup remain available.
Set-Location -LiteralPath $repo
if (git status --porcelain) { throw 'The source checkout changed while building. The candidate has not been activated.' }
if (Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue) { throw 'Port 3100 is now in use. The candidate has not been activated.' }
Run-Native 'git' @('merge','--ff-only',$target)
$marker = Join-Path $repo '.track-task-release.json'
$previous = if (Test-Path -LiteralPath $marker) { Get-Content -Raw -LiteralPath $marker | ConvertFrom-Json } else { $null }
if ($previous) { $previous | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 -LiteralPath (Join-Path $repo '.track-task-previous-release.json') }
@{ revision = $target; releaseDir = $candidate; dataDir = $data; repoRoot = $repo; backup = $backup } | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath "$marker.tmp"
Move-Item -LiteralPath "$marker.tmp" -Destination $marker -Force
Write-Host "Release ready: $target"
if (!$NoStart) { & (Join-Path $repo 'start-server.ps1') -RepoPath $repo }
