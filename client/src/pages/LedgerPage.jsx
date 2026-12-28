import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, createIdempotencyKey } from '../api.js';
import { mmk, points, when } from '../lib/format.js';
import { Wallet } from 'lucide-react';
import { Input } from '../components/ui/input.jsx';

function EntryType({ type, delta }) {
  const positive = delta > 0;
  const styles = type === 'REVERSE' ? 'bg-amber-50 text-amber-700' : positive ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-brand';
  return <span className={`rounded-lg px-2 py-1 text-[10px] font-black tracking-wide ${styles}`}>{type}</span>;
}

export default function LedgerPage({ selectedCustomer, onSelectCustomer, onNavigate, showToast }) {
  const [data, setData] = useState(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reversingId, setReversingId] = useState(null);

  const loadLedger = useCallback(async (customerId) => {
    if (!customerId) { setData(null); return; }
    setLoading(true); setError('');
    try { setData(await api.ledger(customerId)); }
    catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadLedger(selectedCustomer?.id); }, [selectedCustomer?.id, loadLedger]);

  useEffect(() => {
    if (!query.trim()) { setMatches([]); return undefined; }
    let ignore = false;
    const timer = window.setTimeout(async () => {
      try { const result = await api.customers(query); if (!ignore) setMatches(result.customers); }
      catch { if (!ignore) setMatches([]); }
    }, 180);
    return () => { ignore = true; window.clearTimeout(timer); };
  }, [query]);

  const orders = useMemo(() => {
    const seen = new Map();
    for (const row of data?.ledger || []) {
      if (row.order_id && !seen.has(row.order_id)) seen.set(row.order_id, row);
    }
    return [...seen.values()];
  }, [data]);

  const reverse = async (orderId) => {
    if (!window.confirm('Reverse this completed order? Earned points will be removed and redeemed points restored.')) return;
    setReversingId(orderId);
    try {
      const result = await api.reverse(orderId, createIdempotencyKey());
      onSelectCustomer(result.customer);
      await loadLedger(result.customer.id);
      showToast('Order reversed with compensating ledger entries.');
    } catch (requestError) {
      setError(requestError.message);
      showToast(requestError.message, 'error');
    } finally { setReversingId(null); }
  };

  return (
    <div>
      <div className="mb-6 lg:hidden"><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Member history</p><h1 className="mt-1 text-2xl font-black">Wallet ledger</h1></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(320px,0.7fr)_minmax(480px,1.3fr)]">
        <section className="panel overflow-hidden">
          <div className="p-5 sm:p-6"><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Find a wallet</p><h2 className="mt-1 text-lg font-black">Customer history</h2><Input className="mt-5" value={query} onChange={(event) => setQuery(event.target.value)} inputMode="numeric" aria-label="Search wallets by phone, code, or name" placeholder="Phone, code, or name" /></div>
          {selectedCustomer && <button className="mx-4 mb-3 w-[calc(100%-2rem)] rounded-2xl bg-blue-50 p-4 text-left sm:mx-5 sm:mb-4 sm:w-[calc(100%-2.5rem)]" onClick={() => loadLedger(selectedCustomer.id)}><p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">Active wallet</p><p className="mt-1 font-black">{selectedCustomer.name}</p><p className="mt-1 text-sm text-slate-500">{selectedCustomer.phone} · <span className="font-bold text-emerald-700">{points(selectedCustomer.point_balance)}</span></p></button>}
          <div className="max-h-64 overflow-y-auto border-t border-slate-100 p-3 sm:p-4">
            {!selectedCustomer && !query && <p className="p-4 text-center text-sm text-slate-400">Search for a customer to see their wallet.</p>}
            {matches.map((customer) => <button className="mb-1 flex w-full justify-between rounded-xl px-3 py-3 text-left hover:bg-slate-50" key={customer.id} onClick={() => { onSelectCustomer(customer); setQuery(''); setMatches([]); }}><span><span className="block text-sm font-bold">{customer.name}</span><span className="text-xs text-slate-500">{customer.phone}</span></span><span className="text-sm font-black text-emerald-700">{points(customer.point_balance)}</span></button>)}
          </div>
        </section>

        <section className="panel overflow-hidden">
          {!selectedCustomer ? <div className="p-14 text-center"><Wallet className="mx-auto h-7 w-7 text-lavender" aria-hidden="true" /><p className="mt-3 font-bold text-slate-600">Choose a customer to view their wallet.</p><button className="mt-3 text-sm font-bold text-brand" onClick={() => onNavigate('customers')}>Browse customers</button></div> : <>
            <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Current balance</p><h2 className="mt-1 text-2xl font-black">{data?.customer ? points(data.customer.point_balance) : '…'}</h2><p className="mt-1 text-sm text-slate-500">{selectedCustomer.name} · {selectedCustomer.customer_code}</p></div><button className="btn-secondary py-2.5" onClick={() => onNavigate('checkout')}>New checkout</button></div>
            {error && <p className="m-5 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            {loading ? <p className="p-12 text-center text-sm text-slate-400">Loading ledger…</p> : <div className="divide-y divide-slate-100">
              {(data?.ledger || []).length === 0 && <p className="p-12 text-center text-sm text-slate-400">No point activity yet.</p>}
              {(data?.ledger || []).map((entry) => <article className="flex items-center gap-3 p-4 sm:px-6 sm:py-4" key={entry.id}><EntryType type={entry.entry_type} delta={entry.delta_points} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{entry.note || 'Wallet adjustment'}</p><p className="mt-0.5 text-xs text-slate-500">{when(entry.created_at)}{entry.order_id ? ` · Order #${entry.order_id}` : ''}</p></div><p className={`text-sm font-black ${entry.delta_points < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{entry.delta_points > 0 ? '+' : ''}{points(entry.delta_points)}</p></article>)}
            </div>}
            {orders.length > 0 && <div className="border-t border-slate-100 bg-slate-50 p-5 sm:p-6"><p className="text-xs font-bold uppercase tracking-[0.13em] text-slate-500">Order controls</p><div className="mt-3 space-y-2">{orders.map((order) => <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3" key={order.order_id}><p className="text-sm font-bold">Order #{order.order_id} <span className="ml-1 text-xs font-medium text-slate-500">{mmk(order.net_amount)}</span></p>{order.order_status === 'COMPLETED' ? <button className="text-xs font-bold text-rose-600 disabled:opacity-50" onClick={() => reverse(order.order_id)} disabled={reversingId === order.order_id}>{reversingId === order.order_id ? 'Reversing…' : 'Reverse order'}</button> : <span className="text-xs font-bold text-amber-700">Reversed</span>}</div>)}</div></div>}
          </>}
        </section>
      </div>
    </div>
  );
}
