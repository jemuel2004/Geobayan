<#
  Copies your local GeoBayan data (backups\geobayan-local.dump) into a new, EMPTY Neon database.
  Run it once, before the first deploy of the backend on Render.

  - It asks for the Neon connection string (Neon > your project > Connect, "Connection pooling" off).
  - Everything is restored in one transaction: if anything fails, nothing is changed and you can run it again.
  - Your local user accounts are NOT copied (the local admin uses the public development password). The backend
    creates the administrator from ADMIN_EMAIL / ADMIN_PASSWORD on its first start on Render.

  Usage (in the Geobayan folder):   .\scripts\restore-to-neon.ps1
  Make a fresh export first if your local data changed:   .\scripts\export-local-data.ps1
#>
param(
  [string] $DatabaseUrl,
  [string] $DumpFile = (Join-Path $PSScriptRoot '..\backups\geobayan-local.dump')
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

if (-not (Test-Path $DumpFile)) { throw "No export found at $DumpFile. Run .\scripts\export-local-data.ps1 first." }
if (-not $DatabaseUrl) { $DatabaseUrl = (Read-Host 'Paste the Neon connection string (starts with postgresql://)').Trim() }
if ($DatabaseUrl -notmatch '^postgres(ql)?://') { throw 'That is not a connection string: it should start with postgresql://' }
if ($DatabaseUrl -match '-pooler\.') { Write-Host 'Tip: a direct connection (Connection pooling off in Neon) is recommended for restoring.' -ForegroundColor Yellow }

$restore = Find-PgTool 'pg_restore'
$psql = Find-PgTool 'psql'

# Never overwrite a database that already holds GeoBayan data.
$existing = & $psql $DatabaseUrl -tA -c "SELECT to_regclass('public.facilities') IS NOT NULL"
if ($LASTEXITCODE -ne 0) { throw 'Could not connect to Neon. Check the connection string (copy it again from Neon > Connect).' }
if ($existing.Trim() -eq 't') { throw 'This database already has GeoBayan tables. Use a new, empty Neon database (or a new branch).' }

Write-Host 'Restoring your data into Neon (a few minutes)...'
& $restore --no-owner --no-privileges --no-comments --single-transaction --exit-on-error --dbname $DatabaseUrl $DumpFile
if ($LASTEXITCODE -ne 0) { throw 'The restore failed and nothing was changed. See the message above.' }

# Local accounts stay local: the backend creates the administrator from ADMIN_EMAIL / ADMIN_PASSWORD.
& $psql $DatabaseUrl -v ON_ERROR_STOP=1 -q -c "DELETE FROM public.media WHERE purpose = 'avatar'; DELETE FROM public.users; ANALYZE;"
if ($LASTEXITCODE -ne 0) { throw 'The data was restored, but removing the local accounts failed. Run this script again with a new database.' }

Write-Host 'Done. Your data is in Neon:' -ForegroundColor Green
& $psql $DatabaseUrl -c "SELECT (SELECT count(*) FROM public.facilities) AS facilities, (SELECT count(*) FROM public.admin_boundaries) AS boundaries, (SELECT count(*) FROM public.population_stats) AS population_rows, (SELECT count(*) FROM public.datasets) AS datasets, pg_size_pretty(pg_database_size(current_database())) AS size"
Write-Host 'Next: deploy the backend on Render (docs\DEPLOY-VERCEL-RENDER-NEON.md, step 2).'
