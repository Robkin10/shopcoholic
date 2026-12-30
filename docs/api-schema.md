# HTTP contract

Use JSON bodies and same-origin requests. Errors use `{ "error": { "code": "...", "message": "..." } }` with optional details. Invalid input returns 400, missing or expired authentication 401, denied actions 403, conflicts 409 and throttled login 429. All business endpoints require an active internal session.

## Authentication

- `GET /api/health` returns SQLite readiness and journal mode without business records.
- `POST /api/auth/login` accepts `username`, `password` and optional boolean `remember`. A successful response sets the HttpOnly session cookie and returns `user` and `expiresAt`. Expiry is 12 hours or 30 days when remembered.
- `GET /api/auth/me` restores the session. `POST /api/auth/logout` takes an empty JSON object. `POST /api/auth/password` takes `current` and `password` and invalidates the user's sessions.
- `GET /api/context` returns branding and rates. `GET /api/dashboard?days=14` accepts 7, 14, 30 or 90. Staff receive their own purchase activity and recent registrations.

## Customer records

`GET /api/customers?q=&status=active&page=1` accepts name, phone or code and an optional active/inactive filter. `POST /api/customers` requires name and phone. Birthday, address and remarks are optional. `PUT /api/customers/:id` edits the same fields. Only administrators can change `is_active`. `GET /api/customers/:id` and `GET /api/customers/:id/ledger` return the permitted profile and ledger.

## Purchases

`POST /api/checkouts` requires a fresh key per distinct transaction. Use the shared calculation with the selected balance and current context rates to populate `preview`. The server independently computes every value.

```json
{
  "customer_id": 1, "raw_amount": 172000, "points_to_redeem": 10,
  "invoice": "S-123", "remarks": "", "idempotency_key": "example-distinct-key",
  "preview": {
    "rawAmount": 172000, "previousPoints": 0, "pointsEarned": 17,
    "availablePoints": 17, "maxRedeemablePoints": 10, "pointsRedeemed": 10,
    "discountMmk": 3000, "netAmount": 169000, "projectedBalance": 7,
    "rates": {"earning_threshold": 10000, "points_per_threshold": 1, "redemption_block": 10, "discount_per_block": 3000}
  }
}
```

Creation returns 201. The same request and key return 200 without a second charge. Reusing the key for a different purchase is a conflict. `PREVIEW_CHANGED` supplies refreshed customer and rate data for renewed confirmation. `redeem_units` may replace `points_to_redeem` when expressed in complete blocks.

`GET /api/orders` supports `q`, `status` (COMPLETED or REVERSED), `customer`, `operator`, `from`, `to`, `sort` (new, old, largest, smallest) and `page`. Pages contain 25 rows. `export=1` returns all permitted matching rows for Excel. Staff queries always restrict orders to their own operator ID.

## Administrator operations

- `POST /api/customers/:id/adjust` takes `balance`, `direction` (credit or debit), positive `amount`, `reason` and `idempotency_key`.
- `POST /api/orders/:id/reverse` takes `reason` and `idempotency_key`. A blocked reversal returns 409 with `REVERSAL_REVIEW`.
- `GET /api/users` lists accounts. `POST /api/users` creates and `PUT /api/users/:id` updates using name, username, role, is_active and password. Omit password to retain it on edit.
- `GET /api/settings` and `PUT /api/settings` read and update business fields and rates. Send the current revision and `confirm: true` for rate changes.
- `GET /api/audit` supports `action` and `page`.
- `GET /api/reports/:type` accepts daily, monthly, history, spending, earned, redeemed, outstanding, discounts, adjustments, reversals or staff. Optional customer and operator IDs and inclusive YYYY-MM-DD from/to dates constrain results. Outstanding balances span operators.
- `GET /api/insights/:type` accepts spending, frequent, recent, inactive, balance, eligible or birthdays.
