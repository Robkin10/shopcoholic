ALTER TABLE users ADD COLUMN last_login TEXT;
ALTER TABLE users ADD COLUMN updated_at TEXT;
UPDATE users SET updated_at = created_at;

ALTER TABLE customers ADD COLUMN birthday TEXT;
ALTER TABLE customers ADD COLUMN remarks TEXT;
ALTER TABLE customers ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1));
ALTER TABLE customers ADD COLUMN created_by INTEGER REFERENCES users(id);
ALTER TABLE customers ADD COLUMN updated_by INTEGER REFERENCES users(id);
ALTER TABLE customers ADD COLUMN updated_at TEXT;
UPDATE customers SET updated_at = created_at;

ALTER TABLE orders ADD COLUMN invoice TEXT;
ALTER TABLE orders ADD COLUMN remarks TEXT;
ALTER TABLE orders ADD COLUMN operator_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN previous_points INTEGER;
ALTER TABLE orders ADD COLUMN remaining_points INTEGER;
ALTER TABLE orders ADD COLUMN earning_threshold INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE orders ADD COLUMN points_per_threshold INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN redemption_block INTEGER NOT NULL DEFAULT 10;
ALTER TABLE orders ADD COLUMN discount_per_block INTEGER NOT NULL DEFAULT 3000;
ALTER TABLE orders ADD COLUMN customer_name TEXT;
ALTER TABLE orders ADD COLUMN customer_phone TEXT;

ALTER TABLE order_reversals ADD COLUMN reason TEXT;
ALTER TABLE order_reversals ADD COLUMN operator_id INTEGER REFERENCES users(id);

ALTER TABLE point_ledger ADD COLUMN operator_id INTEGER REFERENCES users(id);
ALTER TABLE point_ledger ADD COLUMN previous_balance INTEGER;
ALTER TABLE point_ledger ADD COLUMN new_balance INTEGER;
ALTER TABLE point_ledger ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX idx_adjustment_key ON point_ledger(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Work back from the persisted balance, including any opening credit.
WITH balances AS MATERIALIZED (
  SELECT l.id, c.point_balance - coalesce(sum(l.delta_points) OVER (
    PARTITION BY l.customer_id ORDER BY l.id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ), 0) AS after_points
  FROM point_ledger l JOIN customers c ON c.id=l.customer_id
)
UPDATE point_ledger AS l SET new_balance=b.after_points, previous_balance=b.after_points-l.delta_points
FROM balances b WHERE b.id=l.id;

-- A legacy order without ledger rows has no reliable balance snapshot.
UPDATE orders AS o SET
  previous_points=(SELECT previous_balance FROM point_ledger WHERE order_id=o.id AND entry_type IN ('EARN','REDEEM') ORDER BY id LIMIT 1),
  remaining_points=(SELECT new_balance FROM point_ledger WHERE order_id=o.id AND entry_type IN ('EARN','REDEEM') ORDER BY id DESC LIMIT 1);

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  shop_name TEXT NOT NULL DEFAULT 'Shopcoholic',
  logo TEXT, phone TEXT, address TEXT,
  earning_threshold INTEGER NOT NULL DEFAULT 10000 CHECK(earning_threshold>0),
  points_per_threshold INTEGER NOT NULL DEFAULT 1 CHECK(points_per_threshold>0),
  redemption_block INTEGER NOT NULL DEFAULT 10 CHECK(redemption_block>0),
  discount_per_block INTEGER NOT NULL DEFAULT 3000 CHECK(discount_per_block>0),
  revision INTEGER NOT NULL DEFAULT 1
) STRICT;
INSERT INTO settings(id) VALUES (1);

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  record_id INTEGER,
  previous_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE INDEX idx_audit_action ON audit_logs(action,record_id);
CREATE INDEX idx_orders_status_date ON orders(status,created_at);
CREATE INDEX idx_orders_operator ON orders(operator_id,created_at);
CREATE INDEX idx_orders_customer_status ON orders(customer_id,status,created_at);
CREATE INDEX idx_reversals_date ON order_reversals(created_at);
CREATE INDEX idx_ledger_date ON point_ledger(entry_type,created_at);
CREATE INDEX idx_customers_date ON customers(created_at);

CREATE VIEW customer_totals AS
SELECT customer_id, count(*) AS frequency, max(created_at) AS last_purchase,
  sum(raw_amount) AS gross, sum(net_amount) AS net, sum(discount_mmk) AS discounts,
  sum(points_earned) AS earned, sum(points_redeemed) AS redeemed
FROM orders WHERE status='COMPLETED' GROUP BY customer_id;

CREATE TRIGGER prevent_negative_balance BEFORE UPDATE OF point_balance ON customers
WHEN new.point_balance < 0 OR typeof(new.point_balance) <> 'integer'
BEGIN SELECT RAISE(ABORT,'Invalid point balance'); END;
CREATE TRIGGER preserve_orders BEFORE DELETE ON orders
BEGIN SELECT RAISE(ABORT,'Orders cannot be deleted'); END;
CREATE TRIGGER preserve_ledger BEFORE DELETE ON point_ledger
BEGIN SELECT RAISE(ABORT,'Ledger entries cannot be deleted'); END;
CREATE TRIGGER immutable_ledger BEFORE UPDATE ON point_ledger
BEGIN SELECT RAISE(ABORT,'Ledger entries cannot be edited'); END;
