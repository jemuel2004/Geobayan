<#
  Copies your local GeoBayan data (backups\geobayan-local.dump) into the Neon database of the live site.

  - It asks for the Neon connection string (Neon > your project > Connect, "Connection pooling" off).
  - Works on an empty database, and on one where the API has only created its tables (its first start on
    Render): those empty tables are replaced and the API's user accounts are kept, so you can still sign in.
  - A database that already holds datasets is never replaced, unless you add -Force (all its data is lost).
  - Everything runs in one transaction: if anything fails, nothing is changed and you can run it again.
  - Your local user accounts are not copied (the local admin uses the public development password).

  Usage (in the Geobayan folder):
    powershell -ExecutionPolicy Bypass -File scripts\restore-to-neon.ps1
  Make a fresh export first if your local data changed:
    powershell -ExecutionPolicy Bypass -File scripts\export-local-data.ps1
  Afterwards restart the API on Render (Manual Deploy > Restart service) so it forgets cached results.
#>
param(
  [string] $DatabaseUrl,
  [string] $DumpFile = (Join-Path $PSScriptRoot '..\backups\geobayan-local.dump'),
  [switch] $Force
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

if (-not (Test-Path $DumpFile)) { throw "No export found at $DumpFile. Run scripts\export-local-data.ps1 first." }
if (-not $DatabaseUrl) { $DatabaseUrl = (Read-Host 'Paste the Neon connection string (starts with postgresql://)').Trim() }
if ($DatabaseUrl -notmatch '^postgres(ql)?://') { throw 'That is not a connection string: it should start with postgresql://' }
if ($DatabaseUrl -match '-pooler\.') { Write-Host 'Tip: a direct connection (Connection pooling off in Neon) is recommended for restoring.' -ForegroundColor Yellow }

$restore = Find-PgTool 'pg_restore'
$dump = Find-PgTool 'pg_dump'
$psql = Find-PgTool 'psql'

$exists = & $psql $DatabaseUrl -tA -c "SELECT to_regclass('public.datasets') IS NOT NULL"
if ($LASTEXITCODE -ne 0) { throw 'Could not connect to Neon. Check the connection string (copy it again from Neon > Connect).' }
$hasTables = "$exists".Trim() -eq 't'

$work = Join-Path $env:TEMP "geobayan-restore-$PID"
New-Item -ItemType Directory -Force $work | Out-Null
try {
  $files = @()
  if ($hasTables) {
    $datasets = [int]("$(& $psql $DatabaseUrl -tA -c 'SELECT count(*) FROM public.datasets')".Trim())
    if ($datasets -gt 0 -and -not $Force) {
      throw "This database already holds $datasets dataset(s). Use a new, empty Neon database, or run again with -Force to REPLACE everything in it."
    }
    Write-Host 'The database has GeoBayan tables without data (created by the API): they are replaced, its user accounts are kept.'
    & $dump --data-only --inserts --table=public.users --file="$work\3-live-accounts.sql" $DatabaseUrl
    if ($LASTEXITCODE -ne 0) { throw 'Could not save the user accounts of the live database; nothing was changed.' }
    # client_min_messages: no long "drop cascades to ..." notice (it is expected, not an error).
    Set-Content -Path "$work\0-reset.sql" -Value 'SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;' -Encoding ascii
    $files += "$work\0-reset.sql"
  }

  & $restore --no-owner --no-privileges --no-comments --file="$work\1-data.sql" $DumpFile
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the export file. Make a new one with scripts\export-local-data.ps1.' }
  # Local accounts stay local: the live site keeps its own (or the API creates one from ADMIN_EMAIL / ADMIN_PASSWORD).
  Set-Content -Path "$work\2-accounts.sql" -Value "DELETE FROM public.media WHERE purpose = 'avatar'; DELETE FROM public.users;" -Encoding ascii
  $files += "$work\1-data.sql", "$work\2-accounts.sql"
  if ($hasTables) { $files += "$work\3-live-accounts.sql" }

  Write-Host 'Copying your data into Neon (a few minutes, depending on your internet upload speed)...'
  $psqlArgs = @('-v', 'ON_ERROR_STOP=1', '--single-transaction', '-q')
  foreach ($f in $files) { $psqlArgs += @('-f', $f) }
  $psqlArgs += @('-c', 'ANALYZE')
  & $psql $DatabaseUrl @psqlArgs | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'The copy failed and nothing was changed. See the message above.' }
} finally {
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}

Write-Host 'Done. Your data is in Neon:' -ForegroundColor Green
& $psql $DatabaseUrl -c "SELECT (SELECT count(*) FROM public.facilities) AS facilities, (SELECT count(*) FROM public.admin_boundaries) AS boundaries, (SELECT count(*) FROM public.population_stats) AS population_rows, (SELECT count(*) FROM public.datasets) AS datasets, (SELECT count(*) FROM public.users) AS accounts, pg_size_pretty(pg_database_size(current_database())) AS size"
if (-not $hasTables) { Write-Host 'Next: deploy the API on Render; it creates the administrator from ADMIN_EMAIL / ADMIN_PASSWORD.' }
else { Write-Host 'Next: on Render, geobayan-api > Manual Deploy > Restart service, so the API forgets results cached before the copy.' }
