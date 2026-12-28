import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ReceiptText, Search } from 'lucide-react';
import { api, createIdempotencyKey } from '../api.js';
import { mmk, number, points, when } from '../lib/format.js';
import { Button } from '../components/ui/button.jsx';
import { Input } from '../components/ui/input.jsx';

function WalletBadge({ customer }) {
  if (!customer) return <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500">No wallet selected</span>;
  return <span className="rounded-lg bg-ash/40 px-2.5 py-1 text-xs font-bold text-emerald-700">{points(customer.point_balance)} available</span>;
}

function CustomerLookup({ selectedCustomer, onSelectCustomer, onOpenNewCustomer }) {
  const [query, setQuery] = useState('');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const response = await api.customers(query);
        if (!ignore) setCustomers(response.customers);
      } catch (requestError) {
        if (!ignore) setError(requestError.message);
      } finally {
        if (!ignore) setLoading(false);
      }
    }, 180);
    return () => { ignore = true; window.clearTimeout(timer); };
  }, [query]);

  return (
    <section className="panel overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Step 1</p>
            <h2 className="mt-1 text-lg font-black">Find a customer</h2>
          </div>
          <Button variant="link" size="link" onClick={onOpenNewCustomer}><Plus className="h-4 w-4" aria-hidden="true" />New</Button>
        </div>
        <label className="relative mt-5 block">
          <span className="sr-only">Search by phone, code, or name</span>
          <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-slate-400"><Search className="h-5 w-5" aria-hidden="true" /></span>
          <Input
            className="pl-11"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            inputMode="numeric"
            placeholder="Phone number, code, or name"
          />
        </label>
        <p className="mt-2 text-xs text-slate-400">Phone lookup works with 09 or +95 format.</p>
      </div>

      {selectedCustomer && (
        <div className="m-4 rounded-2xl border border-ash bg-cream/40 p-4 sm:m-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">Selected customer</p>
              <p className="mt-1 text-base font-black">{selectedCustomer.name}</p>
              <p className="mt-0.5 text-sm text-slate-500">{selectedCustomer.phone} · {selectedCustomer.customer_code}</p>
            </div>
            <WalletBadge customer={selectedCustomer} />
          </div>
        </div>
      )}

      <div className="max-h-72 overflow-y-auto px-3 pb-3 sm:px-4 sm:pb-4">
        {loading && <p className="px-2 py-5 text-center text-sm text-slate-400">Looking up customers…</p>}
        {error && <p className="px-2 py-4 text-sm text-rose-600">{error}</p>}
        {!loading && !error && customers.length === 0 && (
          <div className="px-2 py-7 text-center">
            <p className="text-sm font-bold text-slate-600">No customer found</p>
            <button className="mt-1 text-sm font-bold text-brand" onClick={onOpenNewCustomer}>Create a new customer</button>
          </div>
        )}
        {customers.map((customer) => (
          <button
            key={customer.id}
            className={`mb-1 flex w-full items-center justify-between rounded-2xl px-3 py-3 text-left transition hover:bg-slate-50 ${selectedCustomer?.id === customer.id ? 'bg-slate-50' : ''}`}
            onClick={() => onSelectCustomer(customer)}
          >
            <span>
              <span className="block text-sm font-bold text-ink">{customer.name}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{customer.phone} · {customer.customer_code}</span>
            </span>
            <span className="text-sm font-black text-emerald-700">{points(customer.point_balance)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Receipt({ receipt, totals }) {
  if (!receipt) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center">
        <ReceiptText className="mx-auto h-7 w-7 text-lavender" aria-hidden="true" />
        <p className="mt-2 text-sm font-bold text-slate-600">Your receipt will appear here</p>
        <p className="mt-1 text-xs leading-5 text-slate-400">Points are calculated from the pre-discount purchase amount.</p>
      </div>
    );
  }

  const order = receipt.order;
  return (
    <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-emerald-700">Checkout complete</p>
          <p className="mt-1 text-lg font-black">{receipt.customer.name}</p>
        </div>
        <span className="rounded-lg bg-white px-2 py-1 text-xs font-bold text-emerald-700">#{order.id}</span>
      </div>
      <dl className="mt-5 space-y-2 text-sm">
        <div className="flex justify-between text-slate-600"><dt>Raw purchase</dt><dd>{mmk(order.raw_amount)}</dd></div>
        <div className="flex justify-between text-slate-600"><dt>Reward discount</dt><dd>− {mmk(order.discount_mmk)}</dd></div>
        <div className="flex justify-between border-t border-emerald-200 pt-3 text-base font-black text-ink"><dt>Paid</dt><dd>{mmk(order.net_amount)}</dd></div>
      </dl>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-white/80 p-3"><p className="text-xs text-slate-500">Points earned</p><p className="mt-1 font-black text-emerald-700">+{points(order.points_earned)}</p></div>
        <div className="rounded-xl bg-white/80 p-3"><p className="text-xs text-slate-500">Wallet now</p><p className="mt-1 font-black text-brand">{points(receipt.customer.point_balance)}</p></div>
      </div>
      <p className="mt-4 text-xs text-slate-500">{when(order.created_at)}</p>
    </div>
  );
}

export default function CheckoutPage({ selectedCustomer, onSelectCustomer, onOpenNewCustomer, showToast }) {
  const [rawInput, setRawInput] = useState('');
  const [redeemUnits, setRedeemUnits] = useState(0);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retryKey, setRetryKey] = useState(null);

  const totals = useMemo(() => {
    const hasValidRawAmount = /^\d+$/.test(rawInput) && Number.isSafeInteger(Number(rawInput));
    const rawAmount = hasValidRawAmount ? Number(rawInput) : 0;
    const maxUnits = Math.floor((selectedCustomer?.point_balance || 0) / 10);
    const units = Math.max(0, Math.min(Number(redeemUnits) || 0, maxUnits));
    const pointsRedeemed = units * 10;
    const pointsEarned = Math.floor(rawAmount / 10_000);
    const unusedMmk = rawAmount % 10_000;
    const discountMmk = units * 3_000;
    return {
      rawAmount, hasValidRawAmount, maxUnits, units, pointsRedeemed, pointsEarned, unusedMmk, discountMmk,
      netAmount: Math.max(0, rawAmount - discountMmk),
      projectedBalance: selectedCustomer ? selectedCustomer.point_balance - pointsRedeemed + pointsEarned : null,
      hint: `${pointsEarned} pts earned · ${number.format(unusedMmk)} MMK unused on this purchase (no carryover)`
    };
  }, [rawInput, redeemUnits, selectedCustomer]);

  const changeAmount = (event) => {
    const digits = event.target.value.replace(/\D/g, '');
    setRawInput(digits);
    setReceipt(null);
    setError('');
  };

  const submit = async () => {
    setError('');
    if (!selectedCustomer) return setError('Select a customer before checkout.');
    if (!totals.hasValidRawAmount) return setError('Enter a whole-number purchase amount.');

    const idempotencyKey = retryKey || createIdempotencyKey();
    setRetryKey(idempotencyKey);
    setSubmitting(true);
    try {
      const result = await api.checkout({
        customer_id: selectedCustomer.id,
        raw_amount: totals.rawAmount,
        points_to_redeem: totals.pointsRedeemed,
        idempotency_key: idempotencyKey
      });
      setReceipt(result);
      onSelectCustomer(result.customer);
      setRawInput('');
      setRedeemUnits(0);
      setRetryKey(null);
      showToast(result.idempotent ? 'Checkout was already completed.' : 'Checkout saved and wallet updated.');
    } catch (requestError) {
      setError(requestError.message);
      showToast(requestError.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-3 lg:hidden">
        <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Point of sale</p><h1 className="mt-1 text-2xl font-black">Checkout</h1></div>
        <WalletBadge customer={selectedCustomer} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(360px,0.9fr)_minmax(450px,1.1fr)]">
        <CustomerLookup selectedCustomer={selectedCustomer} onSelectCustomer={onSelectCustomer} onOpenNewCustomer={onOpenNewCustomer} />

        <section className="panel overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Step 2</p>
            <h2 className="mt-1 text-lg font-black">Amount & rewards</h2>
          </div>
          <div className="grid gap-5 p-5 sm:p-6 md:grid-cols-[1fr_0.9fr]">
            <div className="space-y-5">
              <label>
                <span className="label">Raw purchase amount</span>
                <div className="relative"><Input className="pr-16 text-xl font-black tabular-nums" value={rawInput ? number.format(totals.rawAmount) : ''} onChange={changeAmount} inputMode="numeric" placeholder="0" /><span className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-xs font-bold text-slate-400">MMK</span></div>
              </label>
              <div className="rounded-2xl bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-3"><p className="text-sm font-bold">Redeem wallet points</p><span className="text-xs font-bold text-slate-400">10 pts = 3,000 MMK</span></div>
                <div className="mt-3 flex items-center gap-3">
                  <Button variant="outline" size="icon" aria-label="Remove one redemption unit" onClick={() => setRedeemUnits((value) => Math.max(0, Number(value || 0) - 1))} disabled={!redeemUnits}><Minus className="h-5 w-5" aria-hidden="true" /></Button>
                  <label className="min-w-0 flex-1"><span className="sr-only">10-point redemption units</span><Input className="py-2 text-center font-black tabular-nums" value={redeemUnits} onChange={(event) => setRedeemUnits(event.target.value.replace(/\D/g, ''))} inputMode="numeric" /><span className="mt-1 block text-center text-xs text-slate-400">10-point units</span></label>
                  <Button variant="outline" size="icon" className="text-brand" aria-label="Add one redemption unit" onClick={() => setRedeemUnits((value) => Math.min(totals.maxUnits, Number(value || 0) + 1))} disabled={!selectedCustomer || totals.units >= totals.maxUnits}><Plus className="h-5 w-5" aria-hidden="true" /></Button>
                </div>
                <p className="mt-3 text-xs font-medium text-slate-500">{selectedCustomer ? `${points(selectedCustomer.point_balance)} available · up to ${totals.maxUnits} unit${totals.maxUnits === 1 ? '' : 's'}` : 'Choose a customer to use points.'}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-900 p-5 text-white">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-cream">Live receipt</p>
              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex justify-between text-white"><dt>Raw amount</dt><dd>{mmk(totals.rawAmount)}</dd></div>
                <div className="flex justify-between text-white"><dt>Point discount</dt><dd>− {mmk(totals.discountMmk)}</dd></div>
                <div className="flex justify-between border-t border-slate-700 pt-4 text-lg font-black"><dt>Net payable</dt><dd>{mmk(totals.netAmount)}</dd></div>
              </dl>
              <div className="mt-5 rounded-xl bg-white/10 p-3"><p className="text-xs leading-5 text-white">{totals.hint}</p><p className="mt-2 text-sm font-bold text-white">Projected wallet: {totals.projectedBalance === null ? '—' : points(totals.projectedBalance)}</p></div>
              <Button variant="outline" className="mt-5 hidden w-full text-slate-900 hover:bg-blue-50 md:inline-flex" onClick={submit} disabled={submitting || !selectedCustomer || rawInput === ''}>{submitting ? 'Saving checkout…' : `Charge ${mmk(totals.netAmount)}`}</Button>
            </div>
          </div>
          {error && <p className="mx-5 mb-5 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 sm:mx-6">{error}</p>}
        </section>
      </div>

      <section className="panel mt-6 p-5 sm:p-6 xl:max-w-[calc(100%-min(450px,50%)-1.5rem)]">
        <div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Latest sale</p><h2 className="mt-1 text-lg font-black">Receipt summary</h2></div>{receipt && <span className="text-xs font-bold text-slate-400">Saved</span>}</div>
        <Receipt receipt={receipt} totals={totals} />
      </section>

      <div className="fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3">
          <div className="min-w-0"><p className="text-xs font-bold text-slate-500">{totals.hint}</p><p className="mt-0.5 text-sm font-black">Net: {mmk(totals.netAmount)} <span className="font-medium text-slate-500">· {totals.projectedBalance === null ? 'select wallet' : points(totals.projectedBalance)}</span></p></div>
          <Button className="shrink-0" onClick={submit} disabled={submitting || !selectedCustomer || rawInput === ''}>{submitting ? 'Saving…' : 'Checkout'}</Button>
        </div>
      </div>
    </div>
  );
}
