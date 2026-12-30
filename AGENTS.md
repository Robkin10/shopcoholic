# Shopcoholic development guide

Shopcoholic is a private CRM for the shop owner and authorized staff. Customers are records only. Read [scope](PROJECT_SCOPE.md), [business rules](BUSINESS_RULES.md), [storage](DATABASE.md), and [API](docs/api-schema.md) before changing workflows.

## Mandatory rules

- Use integer MMK and integer points. Each positive purchase earns whole points independently on its original gross amount. No remainder, expiration or fractional credit.
- The defaults are 1 point per 10,000 MMK and a 3,000 MMK discount per 10 points. Administrators can change the four positive rates with confirmation and an audit entry. Preserve the rates on every order.
- Credit earnings first. Combine them with the opening balance. Limit redemption to whole blocks covered by both available points and the gross amount. Reject excessive discounts, invalid increments and negative balances.
- A first purchase of 172,000 with 10 redeemed leaves 7 points and 169,000 payable. Separate purchases of 54,000 and 68,000 without redemption yield 11 points.
- Revalidate the displayed calculation inside the same immediate transaction as checkout. Require fresh confirmation after a change. Use distinct idempotency keys, compare retries, keep zero-point orders, and never delete financial history.
- Reversals restore redemption before removing earned points. Require an administrator and a reason. Flag insufficient funds without changing the order or wallet. Adjustments also require confirmation, a reason and administrator access.

## Architecture

- Keep one React SPA, Vite, Tailwind, shadcn-style Radix UI, Lucide and Sonner. Reuse the branded palette, responsive sidebar, mobile navigation, sticky checkout, numeric input modes, tabular figures and 44px targets.
- Keep all pure loyalty math in `server/src/domain/loyaltyEngine.js`. Vite and the server import this same file. Keep the Docker client build copy and Vite filesystem permissions scoped to the domain directory.
- Use Express, parameterized SQL and `better-sqlite3` with WAL and foreign keys. Add numbered SQL migrations to `server/src/db/migrations`. Preserve the original schema fixture. Compute purchase totals from completed orders once. Use Asia/Yangon days and UTC storage.
- Normalize Myanmar numbers before search and save. Enforce unique phone text and generated `SHP-XXXXXX` codes. Keep customer and user identities separate.
- Require an active staff session for business APIs and enforce administrator permissions on the server. Scope staff history and exports to that operator. Never log credentials, password hashes, cookies or session secrets.
- Preserve `./data`, its SQLite sidecars and all backups during deployment. Compose mounts it at `/data`. Exclude data, `*.db*`, environment secrets, build outputs, dependencies and lock files from source control and Docker context.
- Use disposable databases for tests. Run the unit, integration, browser and build checks in [README](README.md). Update the documentation when a contract changes.
