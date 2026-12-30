# Shopcoholic

Shopcoholic is an internal CRM and loyalty management system for a Myanmar retail shop. Owners manage customers, purchases, loyalty discounts, staff accounts, reports and audit history. Authorized staff register customers and process purchases. Customers have no accounts.

The app runs a React SPA with Vite, Tailwind, Radix UI, Lucide and Sonner. Express serves the production build and JSON API. SQLite uses `better-sqlite3`, WAL and foreign keys. Sessions live in SQLite. Excel files are generated in the browser with `write-excel-file`.

## First install or upgrade with Docker

Use Docker Compose and PowerShell from the repository root. If upgrading, first stop all writers and make a complete backup as described in [deployment notes](docs/docker.md). Preserve the existing `data` folder and any existing `.env`.

Create a local `.env` only if missing. This command generates a random session secret without printing it.

```powershell
if (-not (Test-Path -LiteralPath .env)) {
  $secret = node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
  (Get-Content .env.example) -replace '^SESSION_SECRET=$', "SESSION_SECRET=$secret" | Set-Content -Encoding ascii .env
  Remove-Variable secret
}
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

If Node is unavailable on the host, copy `.env.example` to `.env` and supply a long random `SESSION_SECRET` from your password manager. If upgrading an existing environment, add missing keys without rotating an active secret unnecessarily.

Startup creates the database or applies pending migrations automatically. For an installation with no internal users, create the first administrator using the interactive command below.

```powershell
docker compose exec shopcoholic npm run create-admin --prefix server
```

Enter a username, full name and password twice. Use 3–64 letters, digits, dots, underscores or hyphens for the username. The password needs at least 12 characters and at most 72 UTF-8 bytes. Password entry is hidden. This command refuses to run once an internal account exists. Sign in at [localhost](http://localhost:3000) and create other accounts in **User Management**. There are no default credentials or public setup routes.

## Configuration

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | Required random secret of at least 32 characters. Keep it private and stable. |
| `SESSION_COOKIE_SECURE` | Use `true` behind HTTPS. Local HTTP uses `false`. The server also detects secure requests. |
| `TRUST_PROXY_HOPS` | Defaults to 0. Set the actual trusted proxy count only when direct access to Express is blocked. |
| `BIND_ADDRESS`, `HOST_PORT` | Compose publishes to `127.0.0.1:3000` by default. |
| `DB_PATH`, `PORT` | Express and the administrator CLI share the database path. Compose sets `/data/shopcoholic.db` and port 3000. |

Keep this application on an internal network. For remote staff, use a trusted HTTPS reverse proxy, preserve the Host header and forward the original protocol. Restrict access to the proxy. See [Docker deployment](docs/docker.md).

## Local development

Use Node.js 22 and npm. The native SQLite binding must match the Node version. A native build toolchain may be necessary if no prebuilt binary is available. Use a separate working database for development.

```powershell
npm.cmd install --prefix server
npm.cmd install --prefix client
$env:DB_PATH = Join-Path (Get-Location) 'data\development.db'
$env:SESSION_SECRET = node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
npm.cmd run create-admin --prefix server
npm.cmd run dev --prefix server
```

Run `npm.cmd run dev --prefix client` in another terminal. Open [Vite](http://localhost:5173). Its `/api` proxy targets Express on port 3000. The CLI and Express read the shell environment directly. Compose reads the root `.env`. To serve the built frontend locally, run the build and use `npm.cmd start --prefix server`.

## Verification

```powershell
npm.cmd test --prefix server
npm.cmd run test:integration --prefix server
npm.cmd run build --prefix client
docker build -t shopcoholic-check:local .
docker run --rm shopcoholic-check:local npm test --prefix server
docker run --rm shopcoholic-check:local npm run test:integration --prefix server
npm.cmd run test:browser --prefix client
```

The Docker checks provide a Node 22 alternative when the host SQLite binding is unavailable. Tests create their own databases. Browser tests use the built test image, a random loopback port, a disposable administrator and installed Edge. Use `BROWSER_CHANNEL=chrome` to select installed Chrome. Screenshots land in the system temporary directory. Neither package defines a lint script.

See [scope](PROJECT_SCOPE.md), [rules and acceptance cases](BUSINESS_RULES.md), [database](DATABASE.md), [HTTP contract](docs/api-schema.md) and [development guide](AGENTS.md).
