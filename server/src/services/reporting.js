import { AppError, dateOnly, positiveId } from '../http.js';
import { match } from './customerService.js';

const localDay = (field) => `date(${field},'+390 minutes')`;
const today = localDay("'now'");
const ordersFrom = ` FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON o.operator_id=u.id `;
const orderFields = `o.id,o.customer_id,c.customer_code,coalesce(o.customer_name,c.name) AS customer_name,
  coalesce(o.customer_phone,c.phone) AS phone,o.invoice,o.remarks,o.created_at,o.status,o.operator_id,u.name AS operator,
  o.raw_amount,o.discount_mmk,o.net_amount,o.points_earned,o.points_redeemed,o.previous_points,o.remaining_points,
  o.earning_threshold,o.points_per_threshold,o.redemption_block,o.discount_per_block`;
const totals = `count(*) AS purchases,coalesce(sum(o.raw_amount),0) AS gross,coalesce(sum(o.discount_mmk),0) AS discounts,
  coalesce(sum(o.net_amount),0) AS net,coalesce(sum(o.points_earned),0) AS earned,coalesce(sum(o.points_redeemed),0) AS redeemed`;

// Bind all external values. Date filters include both local calendar days.
function filters(query, source = 'o', date = source + '.created_at') {
  const where = ['1'],
    params = [];
  if (query.from && query.to && query.from > query.to)
    throw new AppError(400, 'INVALID_DATE', 'Start date must precede end date.');
  if (query.from) {
    where.push(`${date}>=datetime(?,'-390 minutes')`);
    params.push(dateOnly(query.from));
  }
  if (query.to) {
    where.push(`${date}<datetime(?,'+1 day','-390 minutes')`);
    params.push(dateOnly(query.to));
  }
  if (query.operator) {
    where.push(`${source}.operator_id=?`);
    params.push(positiveId(query.operator));
  }
  if (query.customer) {
    where.push('c.id=?');
    params.push(positiveId(query.customer));
  }
  return { where, params };
}

export function history(db, query, staff) {
  const { where, params } = filters(query);
  if (staff.role !== 'ADMIN') {
    where.push('o.operator_id=?');
    params.push(staff.id);
  }
  if (query.status) {
    if (!['COMPLETED', 'REVERSED'].includes(query.status))
      throw new AppError(400, 'INVALID_STATUS', 'Unknown transaction status.');
    where.push('o.status=?');
    params.push(query.status);
  }
  if (query.q) {
    const search = match(
      query.q,
      ['c.name', 'c.customer_code', 'o.customer_name', 'o.invoice', 'CAST(o.id AS TEXT)'],
      "c.phone||' '||coalesce(o.customer_phone,'')"
    );
    where.push(search.sql);
    params.push(...search.params);
  }
  const orderBy = new Map([
    ['new', 'o.created_at DESC,o.id DESC'],
    ['old', 'o.created_at,o.id'],
    ['largest', 'o.net_amount DESC,o.id DESC'],
    ['smallest', 'o.net_amount,o.id DESC']
  ]);
  const sort = orderBy.get(query.sort ?? 'new');
  if (!sort) throw new AppError(400, 'INVALID_SORT', 'Unknown sort option.');
  const from = ordersFrom + ' WHERE ' + where.join(' AND ');
  const total = db
    .prepare('SELECT count(*)' + from)
    .pluck()
    .get(...params);
  const all = query.export === '1';
  if (!all) params.push((positiveId(query.page ?? 1) - 1) * 25);
  const rows = db
    .prepare(
      `SELECT ${orderFields},r.reason,r.created_at AS reversed_at,v.name AS reversed_by
    ${ordersFrom} LEFT JOIN order_reversals r ON r.order_id=o.id LEFT JOIN users v ON r.operator_id=v.id
    WHERE ${where.join(' AND ')} ORDER BY ${sort} ${all ? '' : 'LIMIT 25 OFFSET ?'}`
    )
    .all(...params);
  return { rows, total };
}

function sumRows(rows, keys) {
  return Object.fromEntries(keys.map((key) => [key, rows.reduce((sum, row) => sum + (row[key] ?? 0), 0)]));
}

export function report(db, type, query) {
  if (type === 'outstanding') {
    // Balance at end of day, including opening balances predating the ledger.
    const end = query.to ? dateOnly(query.to) : '9999-12-30';
    const start = query.from ? dateOnly(query.from) : '0001-01-01';
    if (start > end) throw new AppError(400, 'INVALID_DATE', 'Invalid date range.');
    const rows = db
      .prepare(
        `SELECT c.customer_code,c.name,c.phone,
      coalesce(sum(CASE WHEN ${localDay('l.created_at')} BETWEEN ? AND ? THEN l.delta_points ELSE 0 END),0) AS change,
      c.point_balance-coalesce(sum(CASE WHEN ${localDay('l.created_at')}>? THEN l.delta_points ELSE 0 END),0) AS balance
      FROM customers c LEFT JOIN point_ledger l ON l.customer_id=c.id
      WHERE ${localDay('c.created_at')}<=? AND (? IS NULL OR c.id=?) GROUP BY c.id ORDER BY balance DESC`
      )
      .all(
        start,
        end,
        end,
        end,
        query.customer ? positiveId(query.customer) : null,
        query.customer ? positiveId(query.customer) : null
      );
    return { rows, summary: sumRows(rows, ['change', 'balance']) };
  }
  if (type === 'adjustments') {
    const { where, params } = filters(query, 'l');
    const rows = db
      .prepare(
        `SELECT l.created_at,c.customer_code,c.name,u.name AS operator,l.previous_balance,l.delta_points,l.new_balance,l.note
      FROM point_ledger l JOIN customers c ON c.id=l.customer_id LEFT JOIN users u ON u.id=l.operator_id
      WHERE l.entry_type='ADJUST' AND ${where.join(' AND ')} ORDER BY l.id DESC`
      )
      .all(...params);
    return { rows, summary: sumRows(rows, ['delta_points']) };
  }
  const reversed = type === 'reversals';
  const { where, params } = filters(query, reversed ? 'r' : 'o');
  where.push(reversed ? "o.status='REVERSED'" : "o.status='COMPLETED'");
  const groups = new Map([
    ['daily', [`${localDay('o.created_at')} AS day`, 'day']],
    ['monthly', ["strftime('%Y-%m',o.created_at,'+390 minutes') AS month", 'month']],
    ['spending', ['c.customer_code,c.name,c.phone', 'c.id']],
    ['staff', ['u.id AS operator_id,u.name AS operator', 'o.operator_id']]
  ]);
  const group = groups.get(type);
  let columns,
    order = 'ORDER BY o.id DESC',
    from = ordersFrom;
  if (group) {
    columns = group[0] + ',' + totals;
    order = `GROUP BY ${group[1]} ORDER BY ${['daily', 'monthly'].includes(type) ? group[1] : 'net'} DESC`;
  } else if (reversed) {
    columns = `r.created_at AS reversed_at,o.id,c.customer_code,c.name,v.name AS reversed_by,r.reason,
      o.raw_amount AS gross,o.discount_mmk AS discounts,o.net_amount AS net,o.points_earned AS removed,o.points_redeemed AS restored`;
    from += ' JOIN order_reversals r ON r.order_id=o.id LEFT JOIN users v ON r.operator_id=v.id';
    order = 'ORDER BY r.id DESC';
  } else {
    const metric = new Map([
      ['earned', 'o.points_earned'],
      ['redeemed', 'o.points_redeemed'],
      ['discounts', 'o.discount_mmk']
    ]).get(type);
    if (metric) where.push(metric + '>0');
    else if (type !== 'history') throw new AppError(404, 'UNKNOWN_REPORT', 'Unknown report.');
    columns = `o.created_at,o.id,c.customer_code,coalesce(o.customer_name,c.name) AS name,o.invoice,u.name AS operator,
      o.raw_amount AS gross,o.discount_mmk AS discounts,o.net_amount AS net,o.points_earned AS earned,o.points_redeemed AS redeemed`;
  }
  const rows = db.prepare(`SELECT ${columns} ${from} WHERE ${where.join(' AND ')} ${order}`).all(...params);
  const keys = reversed
    ? ['gross', 'discounts', 'net', 'removed', 'restored']
    : ['gross', 'discounts', 'net', 'earned', 'redeemed'];
  return {
    rows,
    summary: {
      purchases: group ? sumRows(rows, ['purchases']).purchases : rows.length,
      ...sumRows(rows, keys)
    }
  };
}

export function dashboard(db, user, days) {
  if (![7, 14, 30, 90].includes(days)) throw new AppError(400, 'INVALID_RANGE', 'Invalid dashboard period.');
  const all = (sql) => db.prepare(sql).all();
  const one = (sql) => db.prepare(sql).get();
  const customers =
    one(`SELECT count(*) AS registered,count(*) FILTER(WHERE ${localDay('created_at')}>=date(${today},'start of month')) AS joined,
    coalesce(sum(point_balance),0) AS outstanding FROM customers`);
  const recentCustomers = all(
    'SELECT id,name,customer_code,created_at FROM customers ORDER BY id DESC LIMIT 5'
  );
  const recent = `SELECT o.id,o.created_at,c.name,c.id AS customer_id,o.net_amount,o.points_redeemed,o.discount_mmk
    ${ordersFrom} WHERE o.status='COMPLETED'`;
  if (user.role !== 'ADMIN')
    return {
      recentCustomers,
      recent: db.prepare(recent + ' AND o.operator_id=? ORDER BY o.id DESC LIMIT 6').all(user.id),
      own: db
        .prepare(
          `SELECT count(*) AS purchases,coalesce(sum(points_redeemed),0) AS redeemed FROM orders
      WHERE operator_id=? AND status='COMPLETED' AND ${localDay('created_at')}=${today}`
        )
        .get(user.id)
    };
  const start = `date(${today},'-${days - 1} days')`;
  const daily = localDay('o.created_at');
  const trend =
    all(`WITH RECURSIVE calendar(day) AS (SELECT ${start} UNION ALL SELECT date(day,'+1 day') FROM calendar WHERE day<${today}),
    sales AS (SELECT ${daily} AS day,${totals} FROM orders o WHERE o.status='COMPLETED' AND ${daily}>=${start} GROUP BY day),
    registrations AS (SELECT ${localDay('created_at')} AS day,count(*) AS joined FROM customers WHERE ${localDay('created_at')}>=${start} GROUP BY day)
    SELECT calendar.day,coalesce(s.net,0) AS net,coalesce(s.gross,0) AS gross,coalesce(s.earned,0) AS earned,
      coalesce(s.redeemed,0) AS redeemed,coalesce(r.joined,0) AS joined
    FROM calendar LEFT JOIN sales s USING(day) LEFT JOIN registrations r USING(day) ORDER BY calendar.day`);
  return {
    customers,
    recentCustomers,
    trend,
    today: one(`SELECT ${totals} FROM orders o WHERE o.status='COMPLETED' AND ${daily}=${today}`),
    monthly: one(
      `SELECT ${totals} FROM orders o WHERE o.status='COMPLETED' AND ${daily}>=date(${today},'start of month')`
    ),
    lifetime: one(`SELECT ${totals} FROM orders o WHERE o.status='COMPLETED'`),
    top: all(`SELECT c.id,c.name,c.customer_code,sum(o.net_amount) AS net ${ordersFrom}
      WHERE o.status='COMPLETED' AND ${daily}>=${start} GROUP BY c.id ORDER BY net DESC LIMIT 10`),
    recent: all(recent + ' ORDER BY o.id DESC LIMIT 5'),
    redemptions: all(recent + ' AND o.points_redeemed>0 ORDER BY o.id DESC LIMIT 5')
  };
}

export function insights(db, segment) {
  const nextBirthday = `date(strftime('%Y',${today})||substr(c.birthday,5),
    CASE WHEN substr(c.birthday,6)<strftime('%m-%d',${today}) THEN '+1 year' ELSE '+0 days' END)`;
  const clauses = new Map([
    ['spending', 'WHERE t.net>0 ORDER BY t.net DESC'],
    ['frequent', 'WHERE t.frequency>0 ORDER BY t.frequency DESC'],
    ['recent', `WHERE ${localDay('c.created_at')} >= date(${today},'-29 days') ORDER BY c.id DESC`],
    ['inactive', 'WHERE c.is_active=0 ORDER BY c.id DESC'],
    ['balance', 'WHERE c.point_balance>0 ORDER BY c.point_balance DESC'],
    [
      'eligible',
      'WHERE c.is_active=1 AND c.point_balance>=(SELECT redemption_block FROM settings) ORDER BY c.point_balance DESC'
    ],
    [
      'birthdays',
      `WHERE c.is_active=1 AND c.birthday IS NOT NULL AND next_birthday BETWEEN ${today} AND date(${today},'+30 days') ORDER BY next_birthday`
    ]
  ]);
  if (!clauses.has(segment)) throw new AppError(400, 'UNKNOWN_SEGMENT', 'Unknown customer insight.');
  return {
    rows: db
      .prepare(
        `SELECT c.id,c.customer_code,c.name,c.phone,c.created_at,c.point_balance,t.net,t.frequency,t.last_purchase,
    ${nextBirthday} AS next_birthday FROM customers c LEFT JOIN customer_totals t ON t.customer_id=c.id ${clauses.get(segment)}`
      )
      .all()
  };
}
