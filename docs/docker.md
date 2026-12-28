# Docker deployment

`Dockerfile` has three stages: it builds the Vite bundle, installs and compiles the production Node dependencies (including `better-sqlite3`) on Debian Bookworm, then copies only the runtime server, dependencies, and built SPA into the final image.

```powershell
docker compose up -d --build
docker compose ps
```

The container listens on port 3000 and serves both the API and React SPA. Its health probe uses the unauthenticated `GET /api/health` endpoint.

Compose bind-mounts the host directory `./data` at `/data` in the container. The live database is `data/shopcoholic.db` on the host (for this Windows checkout, `C:\Project\Shopcoholic\data\shopcoholic.db`) and `/data/shopcoholic.db` in the container. SQLite WAL and shared-memory files may appear beside it. Keep the host `data` directory when rebuilding or replacing containers; it is excluded from Git and the Docker build context.

To make a consistent backup, stop the service with `docker compose stop` and copy the entire host `data` directory, including any SQLite WAL files. For a live backup, use SQLite's backup command from a compatible maintenance tool instead of copying an active database.
