# API contract

All request and response bodies are JSON. Error responses have the shape:

```json
{ "error": { "code": "INVALID_INPUT", "message": "…" } }
```

## Health

`GET /api/health`

Returns `{ "status": "ok", "database": "ready", "journal_mode": "WAL" }`.

## Customers

`GET /api/customers?q=` searches phone, customer code, or name. Phone searches accept local or `+95` input and are matched to the normalized stored number.

`POST /api/customers`

```json
{ "name": "May Thazin", "phone": "+95 9 123 456 789", "address": "Yangon" }
```

Phone numbers are stored in normalized local `09…` format. A duplicate returns HTTP 409 with `DUPLICATE_PHONE`. The server creates a unique `SHP-XXXXXX` customer code.

`GET /api/customers/:id/ledger` returns the customer plus newest-first immutable wallet entries. Order fields are included where an entry belongs to an order.

## Checkout

`POST /api/checkouts`

```json
{
  "customer_id": 8,
  "raw_amount": 125000,
  "points_to_redeem": 10,
  "idempotency_key": "25f3ac6c-4bc1-4f56-a143-9b9cce731db8"
}
```

`raw_amount` is a non-negative whole number. `points_to_redeem` must be a multiple of 10 and must be available in the customer's wallet. `redeem_units` can be used as an alternative to `points_to_redeem`.

The transaction inserts the completed order, deducts redeemed points, grants points calculated from the raw amount, and updates the balance atomically. Retrying the same `idempotency_key` returns the original checkout without changing the wallet again.

## Reversal

`POST /api/orders/:id/reverse`

```json
{ "idempotency_key": "51619f7c-0343-4c96-a910-a7d0b706d194" }
```

Reversal is also an atomic idempotent transaction. It marks the order `REVERSED`, adds `REVERSE` ledger entries to remove earned points and restore any redeemed points, and updates the customer balance. A one-to-one `order_reversals` record protects against a duplicate reversal. Ledger history is never deleted.
