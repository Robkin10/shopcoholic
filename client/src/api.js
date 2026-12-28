async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'Something went wrong.');
    error.code = body?.error?.code;
    throw error;
  }
  return body;
}

export const api = {
  customers: (query = '') => request(`/api/customers${query ? `?q=${encodeURIComponent(query)}` : ''}`),
  createCustomer: (customer) => request('/api/customers', { method: 'POST', body: JSON.stringify(customer) }),
  ledger: (id) => request(`/api/customers/${id}/ledger`),
  checkout: (checkout) => request('/api/checkouts', { method: 'POST', body: JSON.stringify(checkout) }),
  reverse: (orderId, idempotencyKey) => request(`/api/orders/${orderId}/reverse`, {
    method: 'POST', body: JSON.stringify({ idempotency_key: idempotencyKey })
  })
};

export function createIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
