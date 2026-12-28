import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { points, when } from '../lib/format.js';
import { Input } from '../components/ui/input.jsx';

export default function CustomersPage({ selectedCustomer, onSelectCustomer, onOpenNewCustomer, onNavigate }) {
  const [query, setQuery] = useState('');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const result = await api.customers(query);
        if (!ignore) { setCustomers(result.customers); setError(''); }
      } catch (requestError) {
        if (!ignore) setError(requestError.message);
      } finally {
        if (!ignore) setLoading(false);
      }
    }, 180);
    return () => { ignore = true; window.clearTimeout(timer); };
  }, [query]);

  const startCheckout = (customer) => {
    onSelectCustomer(customer);
    onNavigate('checkout');
  };

  const viewWallet = (customer) => {
    onSelectCustomer(customer);
    onNavigate('ledger');
  };

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-4 lg:hidden"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Members</p><h1 className="mt-1 text-2xl font-black">Customers</h1></div><button className="btn-primary py-2.5" onClick={onOpenNewCustomer}>+ Add</button></div>
      <section className="panel overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">Customer directory</p><h2 className="mt-1 text-lg font-black">Loyalty members</h2></div>
          <div className="flex gap-2"><Input className="min-w-0 py-2.5 sm:w-72" value={query} onChange={(event) => setQuery(event.target.value)} inputMode="search" aria-label="Search customers by phone, code, or name" placeholder="Phone, code, or name" /><button className="btn-primary hidden py-2.5 sm:inline-flex" onClick={onOpenNewCustomer}>+ New customer</button></div>
        </div>

        {error && <p className="m-5 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="p-10 text-center text-sm text-slate-400">Loading customers…</p> : customers.length === 0 ? (
          <div className="p-12 text-center"><p className="font-bold text-slate-600">No matching customers</p><button className="mt-2 text-sm font-bold text-brand" onClick={onOpenNewCustomer}>Add the first customer</button></div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.1em] text-slate-400"><tr><th className="px-6 py-3 font-bold">Customer</th><th className="px-6 py-3 font-bold">Phone</th><th className="px-6 py-3 font-bold">Wallet</th><th className="px-6 py-3 font-bold">Joined</th><th className="px-6 py-3" /></tr></thead>
                <tbody>
                  {customers.map((customer) => <tr className={`border-t border-slate-100 ${selectedCustomer?.id === customer.id ? 'bg-blue-50/40' : ''}`} key={customer.id}>
                    <td className="px-6 py-4"><p className="font-bold text-ink">{customer.name}</p><p className="mt-0.5 text-xs text-slate-500">{customer.customer_code}</p></td>
                    <td className="px-6 py-4 text-slate-600">{customer.phone}</td>
                    <td className="px-6 py-4 font-black text-emerald-700">{points(customer.point_balance)}</td>
                    <td className="px-6 py-4 text-xs text-slate-500">{when(customer.created_at)}</td>
                    <td className="px-6 py-4 text-right"><button className="mr-3 text-xs font-bold text-slate-500 hover:text-brand" onClick={() => viewWallet(customer)}>Wallet</button><button className="text-xs font-bold text-brand hover:text-blue-700" onClick={() => startCheckout(customer)}>Checkout →</button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-slate-100 md:hidden">
              {customers.map((customer) => <article key={customer.id} className={`p-4 ${selectedCustomer?.id === customer.id ? 'bg-blue-50/40' : ''}`}>
                <div className="flex justify-between gap-3"><div><p className="font-bold">{customer.name}</p><p className="mt-0.5 text-xs text-slate-500">{customer.phone} · {customer.customer_code}</p></div><p className="shrink-0 font-black text-emerald-700">{points(customer.point_balance)}</p></div>
                <div className="mt-3 flex gap-4"><button className="text-xs font-bold text-slate-500" onClick={() => viewWallet(customer)}>View wallet</button><button className="text-xs font-bold text-brand" onClick={() => startCheckout(customer)}>Checkout →</button></div>
              </article>)}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
