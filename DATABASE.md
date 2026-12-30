# Database and migrations

The production file is `./data/shopcoholic.db` on the host and `/data/shopcoholic.db` inside Compose. `openDatabase` uses better-sqlite3 with WAL, foreign keys and a 5-second busy timeout. SQLite timestamps are UTC. Birthdays are calendar dates. Myanmar reporting boundaries use UTC+06:30.

## Schema

| Object | Purpose and constraints |
| --- | --- |
| `customers` | Unique normalized phone text and generated customer code, contact fields, birthday, remarks, registration and update timestamps, active status, creator and updater links, integer point balance. |
| `orders` | Customer foreign key, identity snapshot for new purchases, gross, discount, net, opening and closing balances, points earned and redeemed, four applied rates, invoice, remarks, operator, UTC time, status and unique checkout key. |
| `point_ledger` | Customer and optional order, operator, signed integer delta, before and after balances, note and creation time. `EARN`, `REDEEM`, `REVERSE` and signed `ADJUST` represent all movements. Manual entries use a unique adjustment key. Updates and deletes are blocked. |
| `order_reversals` | One row per reversed order with unique order and retry keys, actor, reason and timestamp. |
| `customer_totals` | View over completed orders grouped by customer. Provides count, last purchase, gross, discounts, net, earned and redeemed points. It cannot double-count an order with multiple ledger entries. |
| `users` | Internal identity, unique case-insensitive username, bcrypt hash, role, status, creation, change and last login times. |
| `staff_sessions` | Opaque session ID, serialized server session, absolute expiry in milliseconds. Password or role changes and deactivation invalidate existing sessions. |
| `settings` | Single row containing business details, optional embedded logo, four positive integer loyalty rates and an edit revision. |
| `audit_logs` | Actor if known, action, related record ID, selected before and after JSON, reason and time. Record IDs refer to the entity named by the action. No credentials or session identifiers. |
| `schema_migrations` | Applied migration filenames without extensions and application times. |

Indexes cover customer name, registration, customer orders, order status and time, operator, ledger customer/order/type, reversal time, audit action and session expiry.

## Upgrade

1. Stop writers and make a fresh copy of the entire data directory, including WAL sidecars. Preserve older backups. See [deployment](docs/docker.md).
2. Start the updated service with the same bind mount. The server and first administrator CLI both initialize the schema and run pending numbered SQL files once in filename order inside an immediate transaction.
3. The original `schema.sql` remains the baseline. `001_staff_auth` adds internal users and sessions. `002_crm` extends the existing tables, creates the settings, audit and reporting objects, and adds history protections. A failed migration rolls back its batch. Resolve the startup error before trying again.
4. Verify the health check, sample existing customer balances and purchase history. Check `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on a maintenance copy when investigating integrity. Create the first administrator only for an empty users table.
5. To recover, stop writers, preserve the current directory separately, and restore the entire known-good backup with a matching application version. Avoid combining SQLite files and sidecars from different snapshots.

## Historical data and transactions

The migration leaves customer balances and original transaction fields untouched. It populates historical rate columns with the former fixed rates. Ledger snapshots are reconstructed backwards from each current wallet in ledger ID order, retaining an opening balance. A legacy purchase with no ledger movement has unknown before and after balances. Unknown operators and reasons stay empty. Historical names and phones fall back to current customer information when no snapshot exists.

Checkout, adjustment and reversal use immediate transactions. Replays check the operation key before writing. Balance, ledger, purchase data and audit entries commit together. Reversal entries compensate the original purchase. A blocked reversal commits a review audit record alone. New operations reject negative resulting balances. Existing negative legacy balances require an explicit administrator correction.

Financial reports use only completed orders, except the reversal report which uses the reversal date and operator. Outstanding points are the balance at the end of the selected day, reconstructed by subtracting later ledger changes. The start date defines the signed change shown for that period. Operator filtering does not apply to a customer-wide balance.
