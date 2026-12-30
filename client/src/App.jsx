import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PanelLeft,
  ChevronDown,
  LayoutDashboard,
  ReceiptText,
  Users,
  History,
  ChartNoAxesCombined,
  UsersRound,
  ScrollText,
  Settings,
  Menu,
  LogOut,
  KeyRound,
  Search
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { api } from './api.js';
import CheckoutPage from './pages/CheckoutPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import { CustomerSearch, Modal, Loading, Field, Notice, useAction } from './components/Common.jsx';
import Dashboard from './pages/Dashboard.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import Reports from './pages/Reports.jsx';
import { UsersPage, AuditPage, SettingsPage } from './pages/Admin.jsx';
import { useData, request } from './api';
import LoginPage from './pages/LoginPage.jsx';
import BrandMark from './components/BrandMark.jsx';
import NewCustomerDrawer from './components/NewCustomerDrawer.jsx';
import { Button } from './components/ui/button.jsx';

const navigation = [
  ['dashboard', 'Dashboard', LayoutDashboard, Dashboard],
  ['checkout', 'New Transaction', ReceiptText, CheckoutPage],
  ['customers', 'Customers', Users, CustomersPage],
  ['history', 'Transaction History', History, HistoryPage],
  ['reports', 'Reports', ChartNoAxesCombined, Reports],
  ['users', 'User Management', UsersRound, UsersPage],
  ['audit', 'Audit Logs', ScrollText, AuditPage],
  ['settings', 'Settings', Settings, SettingsPage]
];

function Password({ close, done }) {
  const action = useAction();
  return (
    <Modal title="Change password" description="All sessions will be signed out." close={close}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const { current, password, repeat } = Object.fromEntries(new FormData(e.target));
          action.run(async () => {
            if (password !== repeat) throw Error('Passwords do not match.');
            await request('auth/password', { current, password });
            toast.success('Password changed. Sign in again.');
            done();
          });
        }}
      >
        <Field
          title="Current password"
          name="current"
          type="password"
          autoComplete="current-password"
          required
        />
        <Field
          title="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          placeholder="At least 12 characters"
          required
        />
        <Field title="Confirm password" name="repeat" type="password" autoComplete="new-password" required />
        <Notice error={action.error} />
        <Button type="submit" disabled={action.busy}>
          Change password
        </Button>
      </form>
    </Modal>
  );
}

function Workspace({ auth, logout, clearAuth, checkSession, loggingOut }) {
  const user = auth.user;
  const admin = user.role === 'ADMIN';
  const nav = admin ? navigation : navigation.slice(0, 4);
  const [location, setLocation] = useState({ page: 'dashboard' });
  const [collapsed, setCollapsed] = useState(false);
  const [dialog, setDialog] = useState('');
  const [customer, setCustomer] = useState(null);
  const [edit, setEdit] = useState(null);
  const profile = useRef();
  const context = useData('context');
  const [, , , Page] = nav.find(([id]) => id === location.page) || nav[0];
  const title = nav.find(([id]) => id === location.page)?.[1] || 'Dashboard';
  const go = (page, record = null) => {
    setLocation((previous) => ({ page, visit: (previous.visit ?? 0) + 1 }));
    setCustomer(record);
    setDialog('');
    window.scrollTo(0, 0);
  };
  const openProfile = (c) => go('customers', c);
  const close = () => setDialog('');
  const register = (record = null) => {
    setEdit(record);
    setDialog('customer');
  };
  const props = {
    admin,
    user,
    go,
    openProfile,
    register,
    customer,
    setCustomer,
    checkSession,
    rates: context.data?.rates,
    refreshContext: context.reload
  };
  const links = (small = false) =>
    nav.map(([id, label, Icon], i) => (
      <div key={id}>
        {admin && i === 5 && <div className="my-4 border-t" />}
        <button
          className={'navlink ' + (small ? 'justify-center' : '')}
          title={label}
          aria-label={label}
          aria-current={location.page === id ? 'page' : undefined}
          onClick={() => go(id)}
        >
          <Icon size={19} />
          {!small && label}
        </button>
      </div>
    ));
  return (
    <div style={{ '--rail': collapsed ? '84px' : '248px' }}>
      <aside className="fixed inset-y-0 left-0 hidden w-[var(--rail)] flex-col overflow-auto border-r bg-white p-4 lg:flex">
        <div className="mb-8 mt-2 px-1.5">
          <BrandMark brand={context.data?.brand} compact={collapsed} />
        </div>
        <nav aria-label="Primary" className="space-y-1">
          {links(collapsed)}
        </nav>
        <div className="mt-auto pt-8">
          <button className="navlink" aria-label="Toggle sidebar" onClick={() => setCollapsed((v) => !v)}>
            <PanelLeft size={18} />
            {!collapsed && 'Collapse sidebar'}
          </button>
        </div>
      </aside>
      <main className="min-h-screen lg:ml-[var(--rail)]">
        <header className="border-b bg-white">
          <div className="mx-auto flex max-w-[1600px] items-center gap-2 px-4 py-3 sm:gap-5 sm:px-7 lg:px-9 lg:py-4">
            <Button
              variant="ghost"
              className="-ml-2 lg:hidden"
              size="icon"
              aria-label="Menu"
              onClick={() => setDialog('menu')}
            >
              <Menu size={20} />
            </Button>
            <h1 className="mr-auto text-lg font-extrabold tracking-tight md:text-xl">{title}</h1>
            <div className="hidden w-[min(30vw,320px)] md:block">
              <CustomerSearch select={openProfile} />
            </div>
            <Button
              variant="ghost"
              className="md:hidden"
              size="icon"
              aria-label="Search customers"
              onClick={() => setDialog('search')}
            >
              <Search size={19} />
            </Button>
            <details
              ref={profile}
              className="relative"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.open = false;
              }}
            >
              <summary
                className="flex min-h-11 min-w-11 cursor-pointer list-none items-center gap-2"
                aria-label="Profile"
              >
                <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="hidden sm:block">
                  <b className="block max-w-36 truncate">{user.name}</b>
                  <small className="text-slate-500">{admin ? 'Administrator' : 'Staff'}</small>
                </span>
                <ChevronDown size={15} className="hidden sm:block" />
              </summary>
              <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border bg-white p-2 shadow-lift">
                <p className="px-3 py-2 text-xs">
                  {user.name} · {user.role}
                </p>
                <button
                  className="navlink"
                  onClick={() => {
                    profile.current.open = false;
                    setDialog('password');
                  }}
                >
                  <KeyRound size={17} />
                  Change Password
                </button>
                <button className="navlink" onClick={logout} disabled={loggingOut}>
                  <LogOut size={17} />
                  Logout
                </button>
              </div>
            </details>
          </div>
        </header>
        <div className="mx-auto max-w-[1600px] px-4 pb-32 pt-5 sm:px-7 sm:pt-7 lg:px-9 lg:pb-10">
          {context.data ? <Page key={location.visit} {...props} /> : <Loading state={context} />}
        </div>
      </main>
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-20 flex justify-evenly border-t bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {nav.slice(0, 4).map(([id, label, Icon], i) => (
          <button
            key={id}
            className={
              'flex flex-1 flex-col items-center gap-1 py-3 text-xs font-bold ' +
              (location.page === id ? 'bg-blue-50 text-brand' : 'text-slate-500')
            }
            aria-label={label}
            onClick={() => go(id)}
          >
            <Icon size={19} />
            {['Home', 'New', 'Customers', 'History'][i]}
          </button>
        ))}
      </nav>
      {dialog === 'menu' && (
        <Modal title="Shopcoholic" description="Navigation" close={close}>
          <nav className="space-y-1">{links()}</nav>
        </Modal>
      )}
      {dialog === 'search' && (
        <Modal title="Search customers" description="Find a customer by phone, name or ID." close={close}>
          <div className="min-h-[44vh]">
            <CustomerSearch select={openProfile} autoFocus />
          </div>
        </Modal>
      )}
      {dialog === 'password' && <Password close={close} done={clearAuth} />}
      {dialog === 'customer' && (
        <NewCustomerDrawer
          record={edit}
          onClose={close}
          onCreated={(saved) => {
            toast.success(edit ? 'Customer updated.' : 'Customer registered.');
            if (location.page === 'checkout') {
              setCustomer(saved);
              close();
            } else openProfile(saved);
          }}
        />
      )}
      <Toaster position="top-right" richColors closeButton />
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(null);
  const [checking, setChecking] = useState(true);
  const [authError, setAuthError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const authRequest = useRef(0);
  const clearAuth = useCallback(() => {
    authRequest.current += 1;
    setAuth(null);
  }, []);

  const checkSession = useCallback(async () => {
    const request = ++authRequest.current;
    try {
      const result = await api.me();
      if (authRequest.current === request) {
        setAuth(result);
        setAuthError('');
      }
    } catch (error) {
      if (authRequest.current === request) {
        clearAuth();
        setAuthError(error.status === 401 ? '' : 'Could not check your session. Please try again.');
      }
    } finally {
      if (authRequest.current === request || authRequest.current === request + 1) setChecking(false);
    }
  }, [clearAuth]);

  useEffect(() => {
    checkSession();
    const expired = () => {
      clearAuth();
      setChecking(false);
      setAuthError('');
      toast.error('Your session has expired. Please sign in again.');
    };
    window.addEventListener('shopcoholic:session-expired', expired);
    return () => window.removeEventListener('shopcoholic:session-expired', expired);
  }, [checkSession, clearAuth]);

  useEffect(() => {
    if (!auth?.expiresAt) return undefined;
    const delay = Math.min(Math.max(0, auth.expiresAt - Date.now() + 100), 2_147_000_000);
    const timer = window.setTimeout(checkSession, delay);
    return () => window.clearTimeout(timer);
  }, [auth, checkSession]);

  const loggedIn = useCallback((result) => {
    authRequest.current += 1;
    setAuth(result);
    setAuthError('');
  }, []);

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.logout();
      clearAuth();
      setAuthError('');
      toast.success('Signed out successfully.');
    } catch (error) {
      if (error.status === 401) {
        clearAuth();
        setAuthError('');
      } else toast.error(error.message);
    } finally {
      setLoggingOut(false);
    }
  };

  if (checking)
    return (
      <main
        className="grid min-h-screen place-items-center bg-canvas p-6 text-sm font-semibold text-slate-500"
        role="status"
      >
        Checking your session...
      </main>
    );
  if (authError)
    return (
      <main className="grid min-h-screen place-items-center bg-canvas p-6">
        <div className="panel max-w-sm p-7 text-center">
          <p role="alert" className="text-sm text-slate-600">
            {authError}
          </p>
          <Button
            className="mt-5"
            onClick={() => {
              setChecking(true);
              checkSession();
            }}
          >
            Try again
          </Button>
        </div>
      </main>
    );
  if (!auth?.user)
    return (
      <>
        <LoginPage onSuccess={loggedIn} />
        <Toaster position="top-right" richColors closeButton />
      </>
    );

  return <Workspace {...{ auth, logout, clearAuth, checkSession, loggingOut }} />;
}
