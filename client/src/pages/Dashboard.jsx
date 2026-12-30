import { useState } from 'react';
import {
  ArrowUpRight,
  Plus,
  UserPlus,
  Search,
  History,
  Users,
  Coins,
  ReceiptText,
  Wallet,
  Tags,
  CalendarDays,
  Gift
} from 'lucide-react';
import { useData } from '../api';
import { when, dateText, mmk, number, points } from '../lib/format';
import { Button } from '../components/ui/button';
import { Loading, Empty } from '../components/Common';

function Trends({ rows, days, setDays }) {
  const [metric, setMetric] = useState('purchases');
  const [hover, setHover] = useState(null);
  const keys = { purchases: ['gross', 'net'], registrations: ['joined'], points: ['earned', 'redeemed'] }[
    metric
  ];
  const names = {
    gross: 'Gross',
    net: 'Net',
    joined: 'New customers',
    earned: 'Earned',
    redeemed: 'Redeemed'
  };
  const colors = ['#586994', '#9ab098'];
  const format = metric === 'purchases' ? mmk : metric === 'points' ? points : number.format;
  const peak = Math.max(1, ...rows.flatMap((r) => keys.map((k) => r[k])));
  const row = rows[hover];
  const details = (r) => keys.map((k) => names[k] + ' ' + format(r[k])).join(' · ');
  return (
    <section className="card min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Trends</h2>
        <select
          aria-label="Trend and ranking period"
          className="field w-auto"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          {[7, 14, 30, 90].map((n) => (
            <option value={n} key={n}>
              Last {n} days
            </option>
          ))}
        </select>
      </div>
      <div className="my-4 flex flex-wrap gap-1">
        {Object.entries({ purchases: 'Purchases', registrations: 'Registrations', points: 'Points' }).map(
          ([k, title]) => (
            <Button
              variant={metric === k ? 'outline' : 'ghost'}
              className={'px-3 text-xs ' + (metric === k ? 'bg-blue-50 text-brand' : '')}
              key={k}
              onClick={() => setMetric(k)}
            >
              {title}
            </Button>
          )
        )}
      </div>
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {keys.map((key, i) => (
          <div key={key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: colors[i] }} />
            {names[key]} <b>{format(rows.reduce((sum, r) => sum + r[key], 0))}</b>
          </div>
        ))}
      </div>
      <div className="relative">
        <div className="flex h-44 items-end border-b bg-[linear-gradient(to_bottom,#e9eee7_1px,transparent_1px)] bg-[length:100%_25%]">
          {rows.map((r, i) => (
            <div
              key={r.day}
              className="flex h-full min-w-0 flex-1 items-end justify-center gap-[3%] hover:bg-brand/5"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onClick={() => setHover(i)}
            >
              {keys.map((k, j) => (
                <div
                  key={k}
                  className="w-[35%] max-w-6 rounded-t"
                  style={{ height: (r[k] / peak) * 100 + '%', background: colors[j] }}
                />
              ))}
            </div>
          ))}
        </div>
        {row && (
          <div className="pointer-events-none absolute inset-x-0 top-1 mx-auto w-fit rounded-lg bg-ink px-3 py-2 text-xs text-white">
            {dateText(row.day)} · {details(row)}
          </div>
        )}
      </div>
      <div className="mt-2 flex justify-between text-xs text-slate-500">
        {[0, 0.33, 0.66, 1].map((n) => (
          <span key={n}>{dateText(rows[Math.round(n * (rows.length - 1))].day).slice(0, 5)}</span>
        ))}
      </div>
      <details className="mt-3 text-xs text-slate-500">
        <summary className="cursor-pointer py-3">Daily figures</summary>
        <div className="max-h-60 overflow-auto">
          {rows.map((r) => (
            <p className="py-2" key={r.day}>
              {dateText(r.day)} · {details(r)}
            </p>
          ))}
        </div>
      </details>
    </section>
  );
}

function Activity({ title, rows, select, metric }) {
  return (
    <section className="card min-w-0">
      <h2 className="mb-3">{title}</h2>
      {!rows.length ? (
        <Empty>No activity yet</Empty>
      ) : (
        rows.map((r) => (
          <button
            key={r.id}
            onClick={() => select({ id: r.customer_id ?? r.id })}
            className="flex w-full items-center justify-between gap-2 border-t py-3 text-left hover:text-brand"
          >
            <span className="min-w-0">
              <b className="block truncate">{r.name}</b>
              <span className="sub">{when(r.created_at)}</span>
            </span>
            <span className="text-right text-xs font-bold">{metric(r)}</span>
          </button>
        ))
      )}
    </section>
  );
}

export default function Dashboard({ admin, go, register, openProfile }) {
  const [days, setDays] = useState(14);
  const state = useData('dashboard?days=' + days);
  const d = state.data;
  const actions = [
    ['New transaction', Plus, () => go('checkout')],
    ['Register customer', UserPlus, () => register()],
    ['Search customers', Search, () => go('customers')],
    ['View history', History, () => go('history')]
  ];
  if (!d) return <Loading state={state} />;
  const metrics = admin
    ? [
        ['Net today', mmk(d.today.net), Wallet],
        ['Gross today', mmk(d.today.gross), ReceiptText],
        ['Net this month', mmk(d.monthly.net), CalendarDays],
        ['Registered customers', number.format(d.customers.registered), Users],
        ['New this month', number.format(d.customers.joined), UserPlus],
        ['Outstanding points', number.format(d.customers.outstanding), Coins],
        ['Total redeemed', points(d.lifetime.redeemed), Gift],
        ['Total discounts', mmk(d.lifetime.discounts), Tags]
      ]
    : [
        ['My purchases today', d.own.purchases, ReceiptText],
        ['My redemptions today', points(d.own.redeemed), Gift]
      ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2>{admin ? 'Business overview' : 'My activity'}</h2>
          <p className="sub">{when(new Date()).slice(0, 10)} · Yangon</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {actions.map(([name, Icon, act], i) => (
            <Button
              key={name}
              className="px-2 text-xs sm:px-3"
              variant={i ? 'outline' : 'default'}
              onClick={act}
            >
              <Icon size={16} />
              {name}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(([name, value, Icon], i) => (
          <section
            className={'panel min-w-0 p-4 sm:p-5 ' + (!i ? 'border-brand bg-brand text-white' : '')}
            key={name}
          >
            <div
              className={
                'flex items-start justify-between gap-1 text-xs font-semibold ' +
                (!i ? 'text-white' : 'text-slate-500')
              }
            >
              {name}
              <Icon size={17} className="shrink-0" />
            </div>
            <p className="mt-3 text-lg font-extrabold tracking-tight sm:text-xl">{value}</p>
          </section>
        ))}
      </div>
      {admin && (
        <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
          <Trends rows={d.trend} days={days} setDays={setDays} />
          <section className="card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2>Top 10 customers</h2>
              <Button size="link" variant="link" onClick={() => go('reports')}>
                Reports <ArrowUpRight size={15} />
              </Button>
            </div>
            <p className="sub">Net spending · Last {days} days</p>
            {!d.top.length ? (
              <Empty>No purchases in this period</Empty>
            ) : (
              <div className="mt-3 max-h-80 overflow-auto">
                {d.top.map((r, i) => (
                  <button
                    className="flex w-full items-center gap-3 py-2 text-left"
                    key={r.id}
                    onClick={() => openProfile(r)}
                  >
                    <span className="avatar">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap justify-between gap-1 text-xs font-bold">
                        <span>{r.name}</span>
                        <span>{mmk(r.net)}</span>
                      </span>
                      <span className="mt-2 block h-1.5 rounded-full bg-slate-100">
                        <span
                          className="block h-full rounded-full bg-brand"
                          style={{ width: (100 * r.net) / Math.max(1, d.top[0].net) + '%' }}
                        />
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      <div className={'grid gap-5 md:grid-cols-2 ' + (admin ? 'xl:grid-cols-3' : '')}>
        <Activity
          title={admin ? 'Recent purchases' : 'My recent purchases'}
          rows={d.recent}
          select={openProfile}
          metric={(r) => mmk(r.net_amount)}
        />
        {admin && (
          <Activity
            title="Recent redemptions"
            rows={d.redemptions}
            select={openProfile}
            metric={(r) => points(r.points_redeemed)}
          />
        )}
        <Activity
          title="New customers"
          rows={d.recentCustomers}
          select={openProfile}
          metric={(r) => r.customer_code}
        />
      </div>
    </div>
  );
}
