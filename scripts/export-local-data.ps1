<#
  Exports your local GeoBayan database (the one start-geobayan.bat / `npm run dev` uses) to
  backups\geobayan-local.dump, ready for .\scripts\restore-to-neon.ps1.

  The local database must be running: start GeoBayan as usual, or run `npm run db:local` in backend\.
  The development audit log is left out. The file stays on this computer (backups\ is never uploaded to GitHub).

  Usage (in the Geobayan folder):   .\scripts\export-local-data.ps1
#>
param(
  [string] $LocalUrl = 'postgresql://postgres:postgres@127.0.0.1:5433/postgres',
  [string] $OutFile = (Join-Path $PSScriptRoot '..\backups\geobayan-local.dump')
)
# The PostgreSQL tools report problems on stderr and through their exit code, which is checked after each call.
$ErrorActionPreference = 'Continue'

function Find-PgTool([string] $Name) {
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $found = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\$Name.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($found) { return $found.FullName }
  throw "$Name was not found. Install PostgreSQL 18 (its command line tools are enough): https://www.postgresql.org/download/windows/"
}

if (-not (Get-NetTCPConnection -LocalPort 5433 -State Listen -ErrorAction SilentlyContinue)) {
  throw 'The local database is not running. Start GeoBayan (start-geobayan.bat), or run "npm run db:local" in the backend folder, then try again.'
}

$dump = Find-PgTool 'pg_dump'
New-Item -ItemType Directory -Force (Split-Path $OutFile) | Out-Null
Write-Host 'Exporting the local database (about 30 seconds)...'
& $dump --format=custom --no-owner --no-privileges `
  --exclude-table-data=audit_logs --exclude-table-data=staging_facilities `
  --file=$OutFile $LocalUrl
if ($LASTEXITCODE -ne 0) { throw 'The export failed; see the message above.' }

$mb = [math]::Round((Get-Item $OutFile).Length / 1MB, 1)
Write-Host "Done: $OutFile ($mb MB)." -ForegroundColor Green
Write-Host 'Next: .\scripts\restore-to-neon.ps1'
