# Deployment and backups

Compose builds the SPA and Node 22 native dependencies in separate stages. The runtime serves both from one Express process. The health probe checks `GET /api/health`. Compose binds to loopback by default and mounts `./data` at `/data`. The runtime user must be able to write the database directory.

## Before upgrading

Stop any other SQLite writers. If there is an existing Compose service, stop it before copying data. Prepare the environment as described in the [README](../README.md) first so Compose can resolve its configuration.

```powershell
docker compose stop
if ($LASTEXITCODE -ne 0) { throw 'Check running services before continuing' }
$backup = Join-Path (Split-Path (Get-Location) -Parent) ('Shopcoholic-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
if (Test-Path -LiteralPath $backup) { throw 'Backup already exists' }
Copy-Item -LiteralPath .\data -Destination $backup -Recurse -ErrorAction Stop
Get-ChildItem -LiteralPath $backup
```

Keep the entire copy, including SQLite WAL and shared memory files, outside the repository and Docker build context. Restrict access to the backup. It may contain customer details, password hashes and sessions. Keep environment secrets separately.

## Start and inspect

```powershell
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 shopcoholic
```

The first opening of the database runs [pending migrations](../DATABASE.md). For a new staff installation run `docker compose exec shopcoholic npm run create-admin --prefix server` interactively. Sign in, verify balances and history and check that the application reports healthy. Use `docker compose down` to stop the service without removing the bind mount.

Keep the service private. For network deployment, terminate HTTPS at a trusted reverse proxy, set `SESSION_COOKIE_SECURE=true` and the appropriate `TRUST_PROXY_HOPS`, pass the original Host and protocol, and block direct external access to the backend. Use a stable random secret and keep the real `.env` outside Git and the build context.
