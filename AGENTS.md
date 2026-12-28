# AGENTS.md — Shopcoholic Loyalty

## Locked Business Rules (DO NOT CHANGE)
- **Earn basis:** RAW (pre-discount) purchase amount in MMK.
  - `points_earned = Math.floor(raw_amount / 10000)` (below `10,000` = `0`).
  - Calculate each purchase independently. Only earned points accumulate. Never add a previous purchase’s remainder to the current raw amount.
  - `unused_mmk = raw_amount % 10000` applies only to the current receipt. If displayed, use "{points_earned} pts earned · {unused_mmk} MMK unused on this purchase (no carryover)".
  - **Regression test:** A 54,000 MMK purchase earns 5 points. A separate 68,000 MMK purchase earns 6 points. The customer earns 11 points in total. The 4,000 MMK and 8,000 MMK remainders never combine.
- **Redeem:** `10 pts = 3,000 MMK` discount (`N * 10` units allowed if `point_balance >= N * 10`).
- **Net pay:** `Math.max(0, raw_amount - discount_mmk)`.
- **Example:** `151,000` raw, redeem `10 pts` → `148,000` net, **15 pts earned** (RAW basis).

## Architecture & DB Constraints
- Use `better-sqlite3` with WAL mode and `FOREIGN KEYS = ON`.
- Every checkout/reversal MUST run inside a single `db.transaction(...)` with `idempotency_key`.
- Never delete ledger rows; refunds insert compensating `REVERSE` rows in `point_ledger`.
- Normalize `phone` (digits/local format) before lookup or insert; enforce `UNIQUE(phone)`.
- `customer_code` is auto-generated (`SHP-XXXXXX`) and `UNIQUE`.
- Balance after checkout is the previous balance minus redeemed points plus points earned from raw amount. Redemption is limited by the balance before checkout.
- The host `./data` directory is bind-mounted to `/data`; the SQLite file is `./data/shopcoholic.db` on the host and `/data/shopcoholic.db` in the container. Keep database and WAL files outside Git and the Docker build context. Preserve host data and existing backups during deployment.
- The current API has no authentication and Compose publishes port 3000 on all interfaces; account for this before exposing the app.

## UI & Coding Conventions
- Single responsive React SPA (desktop webview + mobile bottom-nav/sticky-bar view).
- Frontend stack: Vite, React, Tailwind CSS, shadcn-style components with Radix UI, Lucide icons, and Sonner toasts. Preserve the existing five-color palette, numeric input modes, tabular numbers, and 44px minimum touch targets.
- Keep pure math in `server/src/domain/loyaltyEngine.js` with unit tests.
- Ignore `data/`, `*.db*`, `dist/`, `node_modules/`, and `package-lock.json`.

## Current Implementation Notes
- A reversal subtracts earned points and restores redeemed points. If earned points have already been spent, the current implementation can leave a negative balance; changes require an explicit business policy decision.
- Customer queries containing no phone digits can match every phone; name/code searches can return unrelated customers.
- Wallet order controls are built from ledger entries, so zero-earned/zero-redeemed orders are not shown for reversal in the UI.
- Checkout idempotency replay returns the existing order for a reused key without comparing request details. Use a unique key for each distinct checkout.
