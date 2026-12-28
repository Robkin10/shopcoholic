# Shopcoholic Point Rewards

A responsive point-of-sale loyalty app for Shopcoholic. It has one React interface for desktop and mobile, an Express API, and a durable SQLite wallet ledger.

The frontend uses React, Vite, Tailwind CSS, shadcn-style components, Radix UI, Lucide icons, and Sonner notifications. The backend uses Node.js, Express, and SQLite through `better-sqlite3`.

## Run with Docker

```powershell
docker compose up -d --build
```

Open `http://localhost:3000`. The database is stored on the host at `data/shopcoholic.db`. Compose mounts the host's `data` directory at `/data` in the container; SQLite is configured for WAL mode and foreign keys on every server connection. The host data directory is excluded from Git and the Docker build context.

The app has no authentication, and Compose publishes port 3000 on all host interfaces. Run it on a trusted network or add access controls before exposing it.

To stop the application without deleting data:

```powershell
docker compose down
```

To back up the database, stop the service and copy the entire host `data` directory, including any SQLite WAL files. See [deployment notes](docs/docker.md) for details.

## Local development

Requires Node.js 22+ plus a working native build toolchain for `better-sqlite3` if a prebuilt binary is not available for your Node version.

```powershell
# From the project root, install dependencies.
npm.cmd install --prefix server
npm.cmd install --prefix client

# In one PowerShell terminal, use an absolute host database path.
$env:DB_PATH = Join-Path (Get-Location) 'data\shopcoholic.db'
npm.cmd run dev --prefix server

# In a second terminal, from the project root:
npm.cmd run dev --prefix client
```

The Vite dev server runs on `http://localhost:5173` and proxies `/api` to Express on port `3000`. Set `DB_PATH` in the server terminal before starting it; without it, the server defaults to `/data/shopcoholic.db`.

## Verification

```powershell
npm test --prefix server
npm run test:integration --prefix server
npm run build --prefix client
docker compose config
```

The unit suite covers reward thresholds, independent purchases, 10-point redemption (including the 25 → 27 balance example), net-pay clamping, and insufficient balance handling. The integration test checks consecutive checkout transactions against SQLite and requires the `better-sqlite3` native binding.

## Reward rules

- Points always use the original, pre-discount amount: `Math.floor(raw_amount / 10000)`. A purchase below 10,000 MMK earns zero points.
- The unused part is `raw_amount % 10000`; for example, `125,000 MMK` earns `12 pts` with `5,000 MMK` unused on this purchase. Remainders do not carry over between purchases.
- Every 10 redeemed points discounts 3,000 MMK. Multiple units are supported up to the customer's balance before the purchase. Points earned on the same purchase cannot fund its redemption.
- Net payable is `Math.max(0, raw_amount - discount_mmk)`. If the discount exceeds the purchase amount, the net is zero and the selected points are still redeemed in full.
- The updated balance is the previous balance minus redeemed points plus points earned on the raw purchase.
- Checkout and reversal create immutable ledger entries inside a SQLite transaction. Reversals use compensating entries instead of deleting history.

For example, separate purchases of 54,000 MMK and 68,000 MMK earn 5 and 6 points respectively, for 11 points total. Their 4,000 MMK and 8,000 MMK remainders do not combine.

## Shop workflow

1. Find a customer by phone, code, or name, or add one using their name and phone. Myanmar phone formats are normalized, duplicate normalized phones are rejected, and a new customer receives an `SHP-XXXXXX` code with a zero-point balance.
2. Select the customer, enter the raw purchase amount in whole MMK, and optionally choose 10-point redemption units. The checkout preview shows the discount, net payable, points earned, unused amount for this purchase, and projected wallet balance.
3. Complete checkout. The server records the order and point ledger entries and updates the wallet in one transaction. The checkout idempotency key prevents the same request from changing the balance twice.
4. Open Wallet to review point activity. To reverse an available completed order, confirm the reversal; the server marks it reversed, removes the points it earned, restores any redeemed points, and records compensating entries. The current implementation can leave a negative balance if previously earned points have already been spent.

Current interface limitations:

- Name and code searches can return unrelated customers because an empty normalized phone search currently matches every phone. Verify the selected customer's phone and code.
- The Wallet screen derives its order controls from ledger entries. An order that both earned and redeemed zero points has no ledger entry and is not shown there for reversal, although the reversal API accepts an order ID.
- Reuse an idempotency key only for the same checkout request. The current checkout API returns the existing order for a reused key without checking whether the new request has different details.

## API

- `GET /api/health` checks database readiness and reports the journal mode.
- `GET /api/customers?q=`, `POST /api/customers`, and `GET /api/customers/:id/ledger` manage customer lookup, creation, and wallet history.
- `POST /api/checkouts` completes a checkout; `POST /api/orders/:id/reverse` reverses an order. Both require an `idempotency_key`.

See [the API contract](docs/api-schema.md) for request bodies and error responses.

## Project structure

- `server/src/domain/loyaltyEngine.js` — earning and redemption calculations.
- `server/src/db/schema.sql` — customer, order, and ledger schema.
- `server/src/services/checkoutService.js` — atomic checkout and reversal transactions.
- `client/src/pages/` — responsive checkout, customer, and ledger views.

See [the API contract](docs/api-schema.md) and [deployment notes](docs/docker.md) for request shapes and operational details.
