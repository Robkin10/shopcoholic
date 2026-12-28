import { useCallback, useState } from 'react';
import { CreditCard, Plus, Users, Wallet } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import CheckoutPage from './pages/CheckoutPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import LedgerPage from './pages/LedgerPage.jsx';
import NewCustomerDrawer from './components/NewCustomerDrawer.jsx';
import { Button } from './components/ui/button.jsx';

const navigation = [
  { id: 'checkout', label: 'Checkout', icon: CreditCard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'ledger', label: 'Wallet', icon: Wallet }
];

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand text-xl font-black text-white shadow-lg shadow-lavender/40">S</span>
      <div>
        <p className="text-base font-black tracking-tight text-ink">Shopcoholic</p>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand">Point rewards</p>
      </div>
    </div>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState('checkout');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const showToast = useCallback((message, tone = 'success') => {
    if (tone === 'error') toast.error(message);
    else toast.success(message);
  }, []);

  const chooseCustomer = useCallback((customer) => {
    setSelectedCustomer(customer);
  }, []);

  const customerCreated = useCallback((customer) => {
    setSelectedCustomer(customer);
    setDrawerOpen(false);
    setActivePage('checkout');
    showToast(`${customer.name} is ready for checkout.`);
  }, [showToast]);

  const pageProps = {
    selectedCustomer,
    onSelectCustomer: chooseCustomer,
    onOpenNewCustomer: () => setDrawerOpen(true),
    onNavigate: setActivePage,
    showToast
  };

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-white px-5 py-7 lg:flex">
        <BrandMark />
        <nav className="mt-12 space-y-2" aria-label="Primary navigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              onClick={() => setActivePage(item.id)}
              aria-current={activePage === item.id ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-bold transition ${
                activePage === item.id ? 'bg-blue-50 text-brand' : 'text-slate-500 hover:bg-slate-50 hover:text-ink'
              }`}
            >
              <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />{item.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl bg-brand p-4 text-white">
          <p className="text-xs font-bold text-cream">Reward rule</p>
          <p className="mt-1 text-sm font-bold">10,000 MMK = 1 point</p>
          <p className="mt-1 text-xs leading-5 text-white">10 points give 3,000 MMK off.</p>
        </div>
      </aside>

      <main className="mx-auto max-w-7xl px-4 pb-48 pt-5 sm:px-6 md:pb-28 lg:ml-64 lg:max-w-none lg:px-10 lg:pb-10 lg:pt-9">
        <header className="mb-6 flex items-center justify-between lg:mb-9">
          <div className="lg:hidden"><BrandMark /></div>
          <div className="hidden lg:block">
            <p className="text-sm font-bold text-slate-400">Loyalty console</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight">{navigation.find((item) => item.id === activePage)?.label}</h1>
          </div>
          <Button variant="outline" className="hidden sm:inline-flex" onClick={() => setDrawerOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> New customer
          </Button>
          <Button
            variant="outline" size="icon" className="text-brand sm:hidden"
            aria-label="Add customer"
            onClick={() => setDrawerOpen(true)}
          ><Plus className="h-5 w-5" aria-hidden="true" />
          </Button>
        </header>

        {activePage === 'checkout' && <CheckoutPage {...pageProps} />}
        {activePage === 'customers' && <CustomersPage {...pageProps} />}
        {activePage === 'ledger' && <LedgerPage {...pageProps} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid h-[calc(76px+env(safe-area-inset-bottom))] grid-cols-3 border-t border-slate-200 bg-white/95 px-3 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur lg:hidden" aria-label="Mobile navigation">
        {navigation.map((item) => (
          <button
            key={item.id}
            onClick={() => setActivePage(item.id)}
            aria-current={activePage === item.id ? 'page' : undefined}
            className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-bold ${activePage === item.id ? 'text-brand' : 'text-slate-400'}`}
          >
            <item.icon className="h-5 w-5" aria-hidden="true" />{item.label}
          </button>
        ))}
      </nav>

      <NewCustomerDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} onCreated={customerCreated} showToast={showToast} />
      <Toaster position="top-right" richColors closeButton />
    </div>
  );
}
