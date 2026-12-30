import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Plus } from 'lucide-react';
import { createIdempotencyKey, useData, request } from '../api';
import { points, mmk, when, dateText, pretty } from '../lib/format';
import { redeemablePoints, calculateDiscount } from '../../../server/src/domain/loyaltyEngine.js';
import { Button } from '../components/ui/button';
import {
  Field,
  Select,
  Modal,
  useAction,
  Loading,
  Table,
  Facts,
  Notice,
  Status,
  Pager
} from '../components/Common';
import HistoryPage from './HistoryPage';

function Adjustment({ customer, close, done }) {
  const [amount, setAmount] = useState('');
  const [direction, setDirection] = useState('credit');
  const [key] = useState(createIdempotencyKey);
  const balance = customer.point_balance;
  const updated = balance + Number(amount) * (direction === 'credit' ? 1 : -1);
  const action = useAction();
  const submit = (e) => {
    e.preventDefault();
    const reason = e.target.elements.reason.value;
    if (
      !window.confirm('Change ' + customer.name + ' from ' + points(balance) + ' to ' + points(updated) + '?')
    )
      return;
    action.run(async () => {
      await request('customers/' + customer.id + '/adjust', {
        direction,
        amount,
        balance,
        reason,
        idempotency_key: key
      });
      toast.success('Point adjustment recorded.');
      done();
    });
  };
  return (
    <Modal title="Adjust points" description={customer.name + ' · ' + customer.customer_code} close={close}>
      <form className="space-y-4" onSubmit={submit}>
        <Select
          title="Action"
          value={direction}
          options={{ credit: 'Add points', debit: 'Deduct points' }}
          onChange={setDirection}
        />
        <Field
          title="Points"
          value={amount}
          inputMode="numeric"
          onChange={(e) => {
            if (/^\d{0,12}$/.test(e.target.value)) setAmount(e.target.value);
          }}
          required
        />
        <Field title="Reason" name="reason" required maxLength={255} />
        <Facts
          items={[
            ['Current balance', points(balance)],
            ['New balance', points(updated)]
          ]}
        />
        <Notice error={updated < 0 ? 'Insufficient points.' : action.error} />
        <Button type="submit" disabled={action.busy || !Number(amount) || updated < 0}>
          Confirm adjustment
        </Button>
      </form>
    </Modal>
  );
}

export default function LedgerPage({ customer, go, register, setCustomer, admin, rates }) {
  const state = useData('customers/' + customer.id + '/ledger');
  const [adjust, setAdjust] = useState(false);
  const [tab, setTab] = useState('purchases');
  const [page, setPage] = useState(1);
  const action = useAction();
  const back = (
    <Button variant="link" size="link" onClick={() => setCustomer(null)}>
      <ArrowLeft size={16} />
      All customers
    </Button>
  );
  if (!state.data)
    return (
      <>
        {back}
        <Loading state={state} />
      </>
    );
  const { customer: c, ledger } = state.data;
  const redeem = redeemablePoints(Math.max(0, c.point_balance), rates);
  const entries = ledger.filter((r) => tab === 'ledger' || r.entry_type === tab);
  function toggle() {
    if (!window.confirm((c.is_active ? 'Deactivate ' : 'Activate ') + c.name + '?')) return;
    action.run(async () => {
      await request('customers/' + c.id, { is_active: !c.is_active }, 'PUT');
      state.reload();
      toast.success('Customer status updated.');
    });
  }
  return (
    <div className="space-y-4">
      {back}
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2>
              {c.name} <Status active={c.is_active} />
            </h2>
            <p className="sub">
              {c.customer_code} · {c.phone}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => register(c)}>
              Edit customer
            </Button>
            {admin && (
              <>
                <Button variant="outline" onClick={toggle} disabled={action.busy}>
                  {c.is_active ? 'Deactivate' : 'Activate'}
                </Button>
                <Button variant="outline" onClick={() => setAdjust(true)}>
                  Adjust points
                </Button>
              </>
            )}
            <Button disabled={!c.is_active} onClick={() => go('checkout', c)}>
              <Plus size={16} />
              New transaction
            </Button>
          </div>
        </div>
        <div className="mt-5 grid gap-5 border-t pt-5 lg:grid-cols-2">
          <Facts
            items={[
              ['Available points', points(c.point_balance)],
              ['Redeemable', points(redeem)],
              ['Potential discount', mmk(calculateDiscount(redeem, rates))],
              ['Purchases', c.frequency || 0],
              ['Last purchase', when(c.last_purchase)],
              ['Total earned', points(c.earned)],
              ['Total redeemed', points(c.redeemed)],
              ...(admin
                ? [
                    ['Lifetime gross', mmk(c.gross)],
                    ['Loyalty discounts', mmk(c.discounts)],
                    ['Lifetime net', mmk(c.net)]
                  ]
                : [])
            ]}
          />
          <Facts
            items={[
              ['Birthday', dateText(c.birthday)],
              ['Address', c.address],
              ['Remarks', c.remarks],
              ['Registered', when(c.created_at)],
              ['Created by', c.creator],
              ['Updated', when(c.updated_at)],
              ['Updated by', c.updater]
            ]}
          />
        </div>
      </section>
      <div className="flex flex-wrap gap-1">
        {Object.entries({
          purchases: 'Purchases',
          ledger: 'Point ledger',
          REDEEM: 'Redemptions',
          ADJUST: 'Adjustments'
        }).map(([key, name]) => (
          <Button
            key={key}
            variant={key === tab ? 'default' : 'ghost'}
            onClick={() => {
              setTab(key);
              setPage(1);
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      {tab === 'purchases' ? (
        <HistoryPage admin={admin} embedded customer={c} onSave={state.reload} />
      ) : (
        <section className="panel">
          <Table
            rows={entries.slice((page - 1) * 25, page * 25)}
            columns={[
              'id',
              'entry_type',
              'delta_points',
              'previous_balance',
              'new_balance',
              'created_at',
              'order_id',
              'operator',
              ...(admin ? ['note'] : [])
            ]}
            render={{
              entry_type: (r) =>
                r.entry_type === 'ADJUST'
                  ? r.delta_points > 0
                    ? 'Manual credit'
                    : 'Manual debit'
                  : pretty(r.entry_type),
              delta_points: (r) => (
                <b className={r.delta_points < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  {r.delta_points > 0 ? '+' : ''}
                  {points(r.delta_points)}
                </b>
              )
            }}
          />
          <Pager total={entries.length} page={page} change={setPage} />
        </section>
      )}
      {adjust && (
        <Adjustment
          customer={c}
          close={() => setAdjust(false)}
          done={() => {
            setAdjust(false);
            state.reload();
          }}
        />
      )}
    </div>
  );
}
