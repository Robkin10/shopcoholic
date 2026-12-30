import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Plus, ReceiptText, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { calculateCheckout, calculateDiscount } from '../../../server/src/domain/loyaltyEngine.js';
import { request, createIdempotencyKey } from '../api';
import { mmk, number, points, when } from '../lib/format';
import { CustomerSearch, Modal, Field, Facts, Notice, useAction } from '../components/Common';
import { Button } from '../components/ui/button';

function Summary({ totals: t }) {
  return (
    <div className="space-y-4">
      <Facts
        items={[
          ['Original purchase', mmk(t.rawAmount)],
          ['Loyalty discount', '− ' + mmk(t.discountMmk)]
        ]}
      />
      <div className="rounded-2xl bg-ink p-5 text-white">
        <p className="text-xs font-semibold text-cream">Net payable</p>
        <p className="mt-1 text-2xl font-extrabold tracking-tight">{mmk(t.netAmount)}</p>
      </div>
      <Facts
        items={[
          ['Points earned', '+ ' + points(t.pointsEarned)],
          ['Points redeemed', '− ' + points(t.pointsRedeemed)],
          ['Remaining balance', points(t.projectedBalance)]
        ]}
      />
    </div>
  );
}

function Redemption({ max, rates, value, change }) {
  const block = rates.redemption_block;
  const count = max / block;
  // Keep long menus usable even for unusually large balances.
  const [page, setPage] = useState(0);
  const start = page * 200;
  return (
    <div className="space-y-2">
      <Field title="Redeem points">
        <select className="field" value={value} onChange={(e) => change(Number(e.target.value))}>
          <option value={0}>No redemption</option>
          {value > 0 && (value <= start * block || value > (start + 200) * block) && (
            <option value={value}>
              {points(value)} (−{mmk(calculateDiscount(value, rates))})
            </option>
          )}
          {Array.from({ length: Math.min(200, count - start) }, (_, i) => {
            const p = (i + 1 + start) * block;
            return (
              <option key={p} value={p}>
                {points(p)} (−{mmk(calculateDiscount(p, rates))})
              </option>
            );
          })}
        </select>
      </Field>
      {count > 200 && (
        <div className="flex items-center justify-between">
          <Button variant="link" disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            {page + 1} / {Math.ceil(count / 200)}
          </span>
          <Button variant="link" disabled={start + 200 >= count} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage({ customer, setCustomer, register, go, rates: initialRates }) {
  const [rates, setRates] = useState(initialRates);
  const [amount, setAmount] = useState('');
  const [redeem, setRedeem] = useState(0);
  const [invoice, setInvoice] = useState('');
  const [remarks, setRemarks] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [now, setNow] = useState(new Date());
  const action = useAction();
  const retry = useRef({});
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const rawAmount = Number(amount);
  const pointBalance = customer?.point_balance ?? 0;
  let preview, invalid;
  if (amount) {
    try {
      const args = { pointBalance, rawAmount, rates };
      const base = calculateCheckout(args);
      preview =
        redeem && redeem <= base.maxRedeemablePoints && redeem % rates.redemption_block === 0
          ? calculateCheckout({ ...args, pointsToRedeem: redeem })
          : base;
    } catch (e) {
      invalid = e.message;
    }
  }
  const chosen = customer ? preview?.pointsRedeemed || 0 : 0;
  useEffect(() => {
    setRedeem(0);
  }, [customer?.id]);
  useEffect(() => {
    if (!chosen) setRedeem(0);
  }, [chosen]);
  const ready = Boolean(customer?.is_active && preview);
  const clear = () => {
    setAmount('');
    setCustomer(null);
    setInvoice('');
    setRemarks('');
    setRedeem(0);
    setReceipt(null);
    retry.current = {};
    window.scrollTo(0, 0);
  };
  const save = () =>
    action.run(async () => {
      const body = {
        customer_id: customer.id,
        raw_amount: rawAmount,
        points_to_redeem: chosen,
        invoice: invoice.trim(),
        remarks: remarks.trim(),
        preview: { ...preview, rates }
      };
      const fingerprint = JSON.stringify(body);
      if (retry.current.fingerprint !== fingerprint)
        retry.current = { fingerprint, key: createIdempotencyKey() };
      try {
        const result = await request('checkouts', { ...body, idempotency_key: retry.current.key });
        setReceipt(result.order);
        setConfirm(false);
        toast.success(result.idempotent ? 'Transaction already recorded.' : 'Transaction saved.');
        window.scrollTo(0, 0);
      } catch (e) {
        if (e.code === 'PREVIEW_CHANGED') {
          setCustomer(e.details.customer);
          setRates(e.details.rates);
          setRedeem(0);
          setConfirm(false);
        }
        throw e;
      }
    });
  if (receipt)
    return (
      <section className="card mx-auto max-w-lg space-y-5">
        <div className="flex items-center gap-3">
          <CheckCircle2 size={32} className="text-emerald-700" />
          <div>
            <h2>
              Transaction #{receipt.id} · {receipt.status === 'COMPLETED' ? 'Completed' : 'Reversed'}
            </h2>
            <p className="sub">
              {receipt.customer_name} · {when(receipt.created_at)}
            </p>
          </div>
        </div>
        <Summary
          totals={{
            rawAmount: receipt.raw_amount,
            discountMmk: receipt.discount_mmk,
            netAmount: receipt.net_amount,
            pointsEarned: receipt.points_earned,
            pointsRedeemed: receipt.points_redeemed,
            projectedBalance: receipt.remaining_points
          }}
        />
        <Button className="w-full" onClick={clear}>
          <Plus size={18} />
          Start another transaction
        </Button>
      </section>
    );
  return (
    <div className="grid min-w-0 items-start gap-5 pb-16 md:grid-cols-[1.3fr_1fr] md:pb-0 xl:grid-cols-[1.6fr_1fr]">
      <div className="min-w-0 space-y-5">
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Customer</h2>
            <Button variant="link" size="link" onClick={() => register()}>
              <Plus size={16} />
              Register customer
            </Button>
          </div>
          {customer ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-canvas p-4">
              <div>
                <b>{customer.name}</b> · <b className="text-emerald-700">{points(pointBalance)}</b>
                <p className="sub">
                  {customer.customer_code} · {customer.phone}
                </p>
                <p className="sub">Last purchase · {when(customer.last_purchase)}</p>
              </div>
              <Button variant="outline" onClick={() => setCustomer(null)}>
                Change
              </Button>
            </div>
          ) : (
            <CustomerSearch placeholder="Phone, customer ID or name" active select={setCustomer} />
          )}
        </section>
        <section className="card space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Purchase</h2>
            <span className="sub">{when(now)}</span>
          </div>
          <Field
            title="Gross purchase amount (MMK)"
            inputMode="numeric"
            placeholder="0"
            className="text-xl font-bold"
            value={amount ? number.format(rawAmount) : ''}
            onChange={(e) => {
              const v = e.target.value.replaceAll(',', '');
              if (/^\d{0,15}$/.test(v)) setAmount(v);
            }}
          />
          <Notice error={invalid} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Field
              title="Invoice reference"
              placeholder="Optional"
              value={invoice}
              onChange={(e) => setInvoice(e.target.value)}
              maxLength={100}
            />
            <Field
              title="Remarks"
              placeholder="Optional"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              maxLength={1000}
            />
          </div>
        </section>
        <section className="card space-y-4">
          <h2>Loyalty points</h2>
          <Facts
            items={[
              ['Previous points', points(pointBalance)],
              ['Newly earned', points(preview?.pointsEarned)],
              ['Total available', customer ? points(preview?.availablePoints ?? pointBalance) : '—'],
              ['Maximum redemption', points(customer ? preview?.maxRedeemablePoints : 0)]
            ]}
          />
          <Redemption
            key={preview?.maxRedeemablePoints}
            rates={rates}
            max={customer && preview ? preview.maxRedeemablePoints : 0}
            value={chosen}
            change={setRedeem}
          />
          <p className="sub">
            {points(rates.redemption_block)} = {mmk(rates.discount_per_block)} off · Newly earned points are
            available immediately.
          </p>
        </section>
      </div>
      <section className="card space-y-5 md:sticky md:top-5">
        <h2 className="flex items-center gap-2">
          <ReceiptText size={19} />
          Transaction summary
        </h2>
        <Summary totals={preview || { projectedBalance: pointBalance }} />
        {!confirm && <Notice error={action.error} />}
        <Button className="hidden w-full md:flex" disabled={!ready} onClick={() => setConfirm(true)}>
          Confirm transaction <ArrowRight size={16} />
        </Button>
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={clear}>
            Clear form
          </Button>
          <Button variant="ghost" onClick={() => go('dashboard')}>
            Cancel
          </Button>
        </div>
      </section>
      <div className="fixed inset-x-0 bottom-[calc(63px+env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-3 border-t bg-white p-3 md:hidden">
        <div>
          <p className="sub">Net payable</p>
          <b>{mmk(preview?.netAmount)}</b>
        </div>
        <Button disabled={!ready} onClick={() => setConfirm(true)}>
          Confirm transaction
        </Button>
      </div>
      {confirm && (
        <Modal
          close={() => {
            if (!action.busy) setConfirm(false);
          }}
          title="Review purchase"
          description={customer.name + ' · ' + customer.phone}
        >
          <div className="space-y-4">
            <Summary totals={preview} />
            <Notice error={action.error} />
            <Button className="w-full" disabled={action.busy} onClick={save}>
              {action.busy ? 'Saving…' : 'Save transaction'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
