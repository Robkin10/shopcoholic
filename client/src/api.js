import { useState, useEffect } from 'react';

export async function request(path, body, method = body ? 'POST' : 'GET') {
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !['auth/login', 'auth/me'].includes(path))
      window.dispatchEvent(new Event('shopcoholic:session-expired'));
    const error = new Error(json.error?.message || 'Unable to complete this request.');
    Object.assign(error, json.error, { status: response.status });
    throw error;
  }
  return json;
}

export const api = {
  login: (credentials) => request('auth/login', credentials),
  me: () => request('auth/me'),
  logout: () => request('auth/logout', {})
};

export const createIdempotencyKey = () =>
  globalThis.crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

export function endpoint(path, params) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return path + '?' + new URLSearchParams(entries);
}

// Never display stale results for a different page, filter or customer.
export function useData(path, delay = 0) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({});
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const data = await request(path);
        if (!cancelled) setState({ path, version, data });
      } catch (error) {
        if (!cancelled) setState({ path, version, error: error.message });
      }
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [path, delay, version]);
  return {
    ...(path && state.path === path && version === state.version ? state : {}),
    reload: () => setVersion((v) => v + 1)
  };
}
