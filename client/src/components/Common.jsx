import { useState, useRef } from 'react';
import { ChevronLeft, ChevronRight, Download, LoaderCircle, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button.jsx';
import { Input } from './ui/input.jsx';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from './ui/sheet.jsx';
import { endpoint, request, useData } from '../api';
import { label, display, points, moneyFields, dateText } from '../lib/format';

export function Modal({ title, description, close, children, wide }) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className={wide ? 'sm:max-w-xl' : ''}>
        <SheetTitle className="pr-12 text-xl font-extrabold">{title}</SheetTitle>
        <SheetDescription className="mb-5 mt-1 pr-8 text-sm text-slate-500">{description}</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  );
}
export function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(fn) {
    if (lock.current) return;
    setBusy(true);
    lock.current = true;
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
      toast.error(e.message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return { run, busy, error };
}
export function Notice({ error }) {
  return error ? (
    <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {error}
    </p>
  ) : null;
}
export function Loading({ state }) {
  return state.error ? (
    <div className="space-y-2 p-4">
      <Notice error={state.error} />
      <Button variant="outline" onClick={state.reload}>
        Try again
      </Button>
    </div>
  ) : (
    <p role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500">
      <LoaderCircle size={17} className="animate-spin" />
      Loading…
    </p>
  );
}
export function Empty({ children = 'No matching records' }) {
  return <p className="p-8 text-center text-sm text-slate-500">{children}</p>;
}
export function Field({ title, children, ...props }) {
  return (
    <label className="block min-w-0">
      <span className="label">{title}</span>
      {children || (props.type === 'date' ? <DateInput {...props} /> : <Input {...props} />)}
    </label>
  );
}
function DateInput({ defaultValue, value, onChange, ...props }) {
  const [date, setDate] = useState(defaultValue || '');
  const selected = value ?? date;
  return (
    <span className="relative block">
      <Input
        {...props}
        className="date-field"
        value={selected}
        onChange={(event) => {
          setDate(event.target.value);
          onChange?.(event);
        }}
      />
      <span aria-hidden="true" className="date-display">
        {selected ? dateText(selected) : 'DD/MM/YYYY'}
      </span>
    </span>
  );
}
export function Select({ title, options, value, onChange, ...props }) {
  return (
    <Field title={title}>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)} {...props}>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </Field>
  );
}
export function Facts({ items }) {
  return (
    <dl className="facts">
      {items.map(([title, value]) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd>{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Status({ active }) {
  return <span className={active ? 'badge' : 'badge muted'}>{active ? 'Active' : 'Inactive'}</span>;
}
export function Pager({ page, total, change }) {
  if (total <= 25) return null;
  return (
    <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
      {total} records · Page {page} of {Math.ceil(total / 25)}
      <Button
        size="icon"
        variant="outline"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => change(page - 1)}
      >
        <ChevronLeft size={17} />
      </Button>
      <Button
        size="icon"
        variant="outline"
        aria-label="Next page"
        disabled={page * 25 >= total}
        onClick={() => change(page + 1)}
      >
        <ChevronRight size={17} />
      </Button>
    </div>
  );
}

export function Table({
  rows,
  columns = Object.keys(rows[0] || {}),
  render = {},
  titles = {},
  onView,
  action = 'Details'
}) {
  if (!rows.length) return <Empty />;
  return (
    <div className="table-wrap" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {columns.map((k) => (
              <th key={k}>{titles[k] || label(k)}</th>
            ))}
            {onView && (
              <th>
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i}>
              {columns.map((k) => (
                <td key={k} data-label={titles[k] ?? label(k)}>
                  {render[k] ? render[k](r) : display(k, r[k])}
                </td>
              ))}
              {onView && (
                <td className="row-action">
                  <Button size="link" variant="link" onClick={() => onView(r)}>
                    {action}
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Export({ title, rows, path, summary }) {
  const { busy, run } = useAction();
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={() =>
        run(async () => {
          const records = path ? (await request(path)).rows : rows;
          if (!records.length) return toast.info('No rows to export.');
          const { default: write } = await import('write-excel-file/browser');
          const keys = Object.keys(records[0]);
          const header = keys.map((key) => ({
            value: label(key) + (moneyFields.includes(key) ? ' (MMK)' : ''),
            fontWeight: 'bold',
            backgroundColor: '#E5E8B6'
          }));
          const data = records.map((row) =>
            keys.map((k) => {
              const v = row[k];
              if (typeof v === 'number' && k !== 'is_active')
                return { type: Number, value: v, format: k.endsWith('id') ? '0' : '#,##0' };
              return { type: String, value: String(display(k, v)) };
            })
          );
          if (summary)
            data.push(
              [],
              ...Object.entries(summary).map(([k, v]) => [
                { value: label(k), fontWeight: 'bold' },
                { value: display(k, v) }
              ])
            );
          await write([header, ...data], { columns: keys.map(() => ({ width: 23 })) }).toFile(
            'Shopcoholic - ' + title + '.xlsx'
          );
        })
      }
    >
      <Download size={16} />
      {busy ? 'Exporting…' : 'Excel'}
    </Button>
  );
}

export function CustomerSearch({
  select,
  active = false,
  placeholder = 'Search customers',
  autoFocus = false
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const state = useData(
    open ? endpoint('customers', { q: query.trim(), status: active ? 'active' : '' }) : null,
    150
  );
  const choose = (c) => {
    setOpen(false);
    setQuery('');
    select(c);
  };
  return (
    <div
      className="relative min-w-0"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <Search size={17} className="absolute left-3.5 top-3.5 text-slate-400" />
      <Input
        className="pl-10"
        autoFocus={autoFocus}
        aria-label={placeholder}
        placeholder={placeholder}
        type="search"
        value={query}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && state.data?.customers.length) {
            e.preventDefault();
            choose(state.data.customers[0]);
          }
        }}
      />
      {open && (
        <div className="search-menu">
          {!state.data ? (
            <Loading state={state} />
          ) : state.data.customers.length === 0 ? (
            <Empty>No customers found</Empty>
          ) : (
            state.data.customers.slice(0, 10).map((c) => (
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 p-3 text-left hover:bg-canvas"
                key={c.id}
                onClick={() => choose(c)}
              >
                <span>
                  <strong>{c.name}</strong>
                  <small className="block text-slate-500">
                    {c.phone} · {c.customer_code}
                  </small>
                </span>
                <span className="shrink-0 text-xs font-bold text-brand">
                  {c.is_active ? points(c.point_balance) : 'Inactive'}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function Filters({ filters, change, admin, customer = true, operator = true }) {
  const users = useData(admin && operator ? 'users' : null);
  return (
    <>
      {['from', 'to'].map((key) => (
        <Field
          key={key}
          title={label(key)}
          type="date"
          value={filters[key] || ''}
          onChange={(e) => change({ [key]: e.target.value })}
        />
      ))}
      {admin && operator && (
        <Select
          title="Operator"
          options={{
            '': 'All operators',
            ...Object.fromEntries((users.data?.users || []).map((u) => [u.id, u.name + ' · ' + u.username]))
          }}
          value={filters.operator || ''}
          onChange={(operator) => change({ operator })}
        />
      )}
      {customer && (
        <div>
          <span className="label">Customer</span>
          {filters.customer ? (
            <Button variant="outline" onClick={() => change({ customer: null })}>
              {filters.customer.name} <X size={15} />
            </Button>
          ) : (
            <CustomerSearch placeholder="All customers" select={(customer) => change({ customer })} />
          )}
        </div>
      )}
    </>
  );
}
