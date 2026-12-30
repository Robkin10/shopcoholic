import { useState } from 'react';
import { toast } from 'sonner';
import { createIdempotencyKey, endpoint, request, useData } from '../api';
import { label, display, when, mmk, pretty } from '../lib/format';
import { Button } from '../components/ui/button';
import {
  Export,
  Field,
  Filters,
  Select,
  Modal,
  Loading,
  Table,
  Pager,
  Notice,
  useAction,
  Facts
} from '../components/Common';

function Detail({ order, admin, close, saved }) {
  const action = useAction();
  const [reverse, setReverse] = useState(false);
  const [key] = useState(createIdempotencyKey);
  const submit = (e) => {
    e.preventDefault();
    const reason = e.target.elements.reason.value;
    if (window.confirm('Reverse transaction #' + order.id + ' and update the point balance?'))
      action.run(async () => {
        await request('orders/' + order.id + '/reverse', { reason, idempotency_key: key });
        toast.success('Transaction reversed.');
        saved();
      });
  };
  const keys = [
    'customer_code',
    'phone',
    'invoice',
    'operator',
    'status',
    'raw_amount',
    'discount_mmk',
    'net_amount',
    'previous_points',
    'points_earned',
    'points_redeemed',
    'remaining_points',
    'earning_threshold',
    'points_per_threshold',
    'redemption_block',
    'discount_per_block',
    'remarks'
  ];
  if (order.status === 'REVERSED') keys.push('reversed_by', 'reversed_at', 'reason');
  return (
    <Modal
      title={'Transaction #' + order.id}
      description={order.customer_name + ' · ' + when(order.created_at)}
      close={close}
    >
      <Facts items={keys.map((k) => [label(k), display(k, order[k])])} />
      {admin &&
        order.status === 'COMPLETED' &&
        (reverse ? (
          <form onSubmit={submit} className="mt-5 space-y-3 border-t pt-4">
            <p>
              Restore {order.points_redeemed} redeemed points and remove {order.points_earned} earned points.
            </p>
            <Field title="Reversal reason" name="reason" required maxLength={255} />
            <Notice error={action.error} />
            <Button className="bg-rose-700 hover:bg-rose-800" type="submit" disabled={action.busy}>
              Confirm reversal
            </Button>
          </form>
        ) : (
          <Button className="mt-4 w-full text-rose-700" variant="outline" onClick={() => setReverse(true)}>
            Reverse transaction
          </Button>
        ))}
    </Modal>
  );
}

export default function HistoryPage({ admin, customer, embedded = false, onSave }) {
  const [filters, setFilters] = useState({ customer });
  const [detail, setDetail] = useState(null);
  const [page, setPage] = useState(1);
  const change = (values) => {
    setFilters({ ...filters, ...values });
    setPage(1);
  };
  const path = endpoint('orders', { ...filters, page, q: filters.q?.trim(), customer: filters.customer?.id });
  const state = useData(path, filters.q ? 180 : 0);
  return (
    <div className="space-y-4">
      {!embedded && (
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2>{admin ? 'All transactions' : 'My transactions'}</h2>
            <Button
              variant="ghost"
              onClick={() => {
                setFilters({});
                setPage(1);
              }}
            >
              Reset filters
            </Button>
          </div>
          <div className="filters history-filters">
            <Field
              title="Search transactions"
              placeholder="ID, name, phone or invoice"
              type="search"
              value={filters.q || ''}
              onChange={(e) => change({ q: e.target.value })}
            />
            <Filters {...{ filters, change, admin }} />
            <Select
              title="Status"
              options={{ '': 'All statuses', COMPLETED: 'Completed', REVERSED: 'Reversed' }}
              value={filters.status || ''}
              onChange={(status) => change({ status })}
            />
          </div>
        </section>
      )}
      <section className="panel">
        <div className="bar">
          <div>
            <h2>
              {embedded ? 'Purchase history' : 'Transactions'}{' '}
              {state.data && <span className="sub"> · {state.data.total}</span>}
            </h2>
            {!admin && <p className="sub">Only transactions you processed</p>}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <select
              aria-label="Sort transactions"
              className="field w-auto"
              value={filters.sort || 'new'}
              onChange={(e) => change({ sort: e.target.value })}
            >
              <option value="new">Newest first</option>
              <option value="old">Oldest first</option>
              <option value="largest">Highest net</option>
              <option value="smallest">Lowest net</option>
            </select>
            <Export title="Transactions" path={path + '&export=1'} />
          </div>
        </div>
        {!state.data ? (
          <Loading state={state} />
        ) : (
          <>
            <Table
              rows={state.data.rows}
              columns={['id', 'customer_name', 'net_amount', 'status', 'created_at', 'invoice', 'operator']}
              titles={{ customer_name: 'Customer' }}
              render={{
                id: (r) => (
                  <button className="font-bold text-brand" onClick={() => setDetail(r)}>
                    #{r.id}
                  </button>
                ),
                customer_name: (r) => (
                  <div>
                    <b>{r.customer_name}</b>
                    <p className="sub">{r.phone}</p>
                  </div>
                ),
                net_amount: (r) => <b>{mmk(r.net_amount)}</b>,
                status: (r) => (
                  <span className={r.status === 'COMPLETED' ? 'badge' : 'badge muted'}>
                    {pretty(r.status)}
                  </span>
                )
              }}
              onView={setDetail}
            />
            <Pager total={state.data.total} page={page} change={setPage} />
          </>
        )}
      </section>
      {detail && (
        <Detail
          order={detail}
          admin={admin}
          close={() => setDetail(null)}
          saved={() => {
            setDetail(null);
            state.reload();
            onSave?.();
          }}
        />
      )}
    </div>
  );
}
