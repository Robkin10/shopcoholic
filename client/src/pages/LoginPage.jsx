import { useRef, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, LockKeyhole, UserRound } from 'lucide-react';
import { api } from '../api.js';
import BrandMark from '../components/BrandMark.jsx';
import { Button } from '../components/ui/button.jsx';
import { Input } from '../components/ui/input.jsx';

export default function LoginPage({ onSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }
    submitting.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await api.login({ username: username.trim(), password, remember });
      setPassword('');
      onSuccess(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center login-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <BrandMark />
        </div>
        <section className="panel p-6 sm:p-9">
          <div className="mb-7">
            <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-cream/60 text-brand">
              <LockKeyhole className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Welcome Back</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">CRM &amp; Loyalty Management System</p>
          </div>
          <form onSubmit={submit} className="space-y-5">
            <label className="block">
              <span className="label">Username</span>
              <span className="relative block">
                <UserRound
                  className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  className="pl-11"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  maxLength={64}
                  placeholder="Enter your username"
                  required
                />
              </span>
            </label>
            <label className="block">
              <span className="label">Password</span>
              <span className="relative block">
                <LockKeyhole
                  className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  className="pl-11 pr-14"
                  type={visible ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setVisible((value) => !value)}
                  aria-label={visible ? 'Hide password' : 'Show password'}
                  aria-pressed={visible}
                  className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:text-brand"
                >
                  {visible ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-slate-600">
              <input
                type="checkbox"
                className="h-4 w-4 !min-h-0 accent-brand"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              Remember Me
            </label>
            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </Button>
          </form>
        </section>
        <p className="mt-6 text-center text-xs text-slate-500">Internal access only</p>
      </div>
    </main>
  );
}
