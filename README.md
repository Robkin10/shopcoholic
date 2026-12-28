# Shopcoholic Point Rewards

A responsive point-of-sale loyalty app for Shopcoholic. It has one React interface for desktop and mobile, an Express API, and a durable SQLite wallet ledger.

## Run with Docker

```powershell
docker compose up -d --build
```

Open `http://localhost:3000`. The named `shopcoholic-data` Docker volume persists the database at `/data/shopcoholic.db`; SQLite is configured for WAL mode and foreign keys on every server connection.

To stop the application without deleting data:

```powershell
docker compose down
```

## Local development

Requires Node.js 22+ plus a working native build toolchain for `better-sqlite3` if a prebuilt binary is not available for your Node version.

```powershell
npm install --prefix server
npm install --prefix client
npm run dev --prefix server
npm run dev --prefix client
```

The Vite dev server runs on `http://localhost:5173` and proxies `/api` to Express on port `3000`. For a local database, set `DB_PATH` to a writable path, for example `data/shopcoholic.db`.

## Verification

```powershell
npm test --prefix server
npm run test:integration --prefix server
npm run build --prefix client
docker compose config
```

The unit suite covers reward thresholds, independent purchases, 10-point redemption (including the 25 → 27 balance example), net-pay clamping, and insufficient balance handling. The integration test checks consecutive checkout transactions against SQLite and requires the `better-sqlite3` native binding.

## Reward rules

- Points always use the original, pre-discount amount: `Math.floor(raw_amount / 10000)`.
- The unused part is `raw_amount % 10000`; for example, `125,000 MMK` earns `12 pts` with `5,000 MMK` unused on this purchase. Remainders do not carry over between purchases.
- Every 10 redeemed points discounts `3,000 MMK`. Multiple units are supported.
- Net payable is never below zero.
- Checkout and reversal create immutable ledger entries inside a SQLite transaction. Reversals use compensating entries instead of deleting history.

For example, separate purchases of 54,000 MMK and 68,000 MMK earn 5 and 6 points respectively, for 11 points total. Their 4,000 MMK and 8,000 MMK remainders do not combine.

## Project structure

- `server/src/domain/loyaltyEngine.js` — earning and redemption calculations.
- `server/src/db/schema.sql` — customer, order, and ledger schema.
- `server/src/services/checkoutService.js` — atomic checkout and reversal transactions.
- `client/src/pages/` — responsive checkout, customer, and ledger views.

See [the API contract](docs/api-schema.md) and [deployment notes](docs/docker.md) for request shapes and operational details.
