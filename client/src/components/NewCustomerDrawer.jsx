import { useState } from 'react';
import { api } from '../api.js';
import { Button } from './ui/button.jsx';
import { Input } from './ui/input.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './ui/sheet.jsx';

export default function NewCustomerDrawer({ open, onClose, onCreated, showToast }) {
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { customer } = await api.createCustomer(form);
      setForm({ name: '', phone: '', address: '' });
      onCreated(customer);
    } catch (requestError) {
      setError(requestError.message);
      showToast(requestError.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <SheetContent>
        <div className="mb-6 pr-12">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand">New loyalty member</p>
            <SheetTitle className="mt-1 text-xl font-black">Add customer</SheetTitle>
            <SheetDescription className="mt-1 text-sm text-slate-500">Create a wallet for a new customer.</SheetDescription>
          </div>
        </div>
        <form className="space-y-4" onSubmit={submit}>
          <label>
            <span className="label">Full name</span>
            <Input name="name" value={form.name} onChange={change} maxLength="120" placeholder="e.g. May Thazin" autoFocus required />
          </label>
          <label>
            <span className="label">Phone number</span>
            <Input name="phone" value={form.phone} onChange={change} inputMode="numeric" maxLength="20" placeholder="09 123 456 789" required />
            <span className="mt-1 block text-xs text-slate-400">+95 and local 09 formats are saved as one number.</span>
          </label>
          <label>
            <span className="label">Address <span className="normal-case tracking-normal text-slate-400">optional</span></span>
            <textarea className="field min-h-20 resize-none" name="address" value={form.address} onChange={change} maxLength="500" placeholder="Township, city" />
          </label>
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
          <div className="flex gap-3 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={saving}>{saving ? 'Saving…' : 'Create customer'}</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
