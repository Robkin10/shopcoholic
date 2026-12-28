# Docker deployment

`Dockerfile` has three stages: it builds the Vite bundle, installs and compiles the production Node dependencies (including `better-sqlite3`) on Debian Bookworm, then copies only the runtime server, dependencies, and built SPA into the final image.

```powershell
docker compose up -d --build
docker compose ps
```

The container listens on port 3000 and serves both the API and React SPA. Its health probe uses the unauthenticated `GET /api/health` endpoint.

The compose named volume `shopcoholic-data` is mounted at `/data`; the live database is `/data/shopcoholic.db`. Do not delete this volume during normal deployments.

To make a consistent backup while the app is running, use SQLite's backup command from a compatible maintenance container or briefly stop the service, then copy the database together with its `-wal` and `-shm` files. Restore all three files as a set if they exist.
