import { useState } from 'react';
import { Plus } from 'lucide-react';
import { endpoint, useData } from '../api';
import { points, when } from '../lib/format';
import { Button } from '../components/ui/button';
import { Field, Loading, Pager, Select, Status, Table } from '../components/Common';
import LedgerPage from './LedgerPage';

export default function CustomersPage(props) {
  const { customer, register, openProfile, go } = props;
  const [q, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const state = useData(customer ? null : endpoint('customers', { q: q.trim(), page, status }), 180);
  if (customer) return <LedgerPage key={customer.id} {...props} />;
  return (
    <section className="panel">
      <div className="bar">
        <h2>Customer directory {state.data && <span className="sub"> · {state.data.total}</span>}</h2>
        <Button onClick={() => register()}>
          <Plus size={17} />
          Register customer
        </Button>
      </div>
      <div className="grid gap-4 p-5 sm:grid-cols-[1fr_200px]">
        <Field
          title="Find a customer"
          type="search"
          placeholder="Phone, customer ID or name"
          value={q}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
        <Select
          title="Status"
          value={status}
          options={{ '': 'All customers', active: 'Active', inactive: 'Inactive' }}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
      </div>
      {!state.data ? (
        <Loading state={state} />
      ) : (
        <>
          <Table
            rows={state.data.customers}
            columns={['name', 'point_balance', 'is_active', 'last_purchase', 'created_at', 'sale']}
            titles={{ name: 'Customer', created_at: 'Registered', sale: '' }}
            render={{
              name: (c) => (
                <button className="text-left" onClick={() => openProfile(c)}>
                  <b className="text-brand">{c.name}</b>
                  <p className="sub">
                    {c.phone} · {c.customer_code}
                  </p>
                </button>
              ),
              point_balance: (c) => <b>{points(c.point_balance)}</b>,
              is_active: (c) => <Status active={c.is_active} />,
              created_at: (c) => when(c.created_at).slice(0, 10),
              sale: (c) => (
                <Button variant="outline" disabled={!c.is_active} onClick={() => go('checkout', c)}>
                  New transaction
                </Button>
              )
            }}
            onView={openProfile}
            action="Profile"
          />
          <Pager total={state.data.total} page={page} change={setPage} />
        </>
      )}
    </section>
  );
}
