import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useData, request, endpoint } from '../api';
import {
  Field,
  Select,
  Loading,
  Pager,
  Table,
  Modal,
  Status,
  Facts,
  Notice,
  useAction
} from '../components/Common';
import { Button } from '../components/ui/button';
import { pretty, when, display, label } from '../lib/format';
import { DEFAULT_RATES } from '../../../server/src/domain/loyaltyEngine.js';

function UserEditor({ record, close, done }) {
  const [role, setRole] = useState(record.role || 'STAFF');
  const [active, setActive] = useState(String(record.is_active ?? 1));
  const action = useAction();
  const submit = (e) => {
    e.preventDefault();
    const { name, username, password, repeat } = Object.fromEntries(new FormData(e.target));
    action.run(async () => {
      if (password !== repeat) throw Error('Passwords do not match.');
      if (
        !window.confirm(
          record.id
            ? 'Save changes to ' + username + '?'
            : 'Create the ' + role.toLowerCase() + ' account for ' + username + '?'
        )
      )
        return;
      await request(
        record.id ? 'users/' + record.id : 'users',
        { name, username, password: password || undefined, is_active: Number(active), role },
        record.id ? 'PUT' : 'POST'
      );
      toast.success('Account saved.');
      done();
    });
  };
  return (
    <Modal
      title={record.id ? 'Edit user' : 'Create user'}
      description={
        record.id ? 'Leave both password fields empty to keep the current password.' : 'Internal users only.'
      }
      close={close}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field title="Full name" name="name" maxLength={120} defaultValue={record.name} required />
        <Field
          title="Username"
          name="username"
          autoComplete="off"
          maxLength={64}
          minLength={3}
          defaultValue={record.username}
          required
        />
        <Select
          title="Role"
          value={role}
          onChange={setRole}
          options={{ STAFF: 'Staff', ADMIN: 'Administrator' }}
        />
        <Select title="Status" value={active} onChange={setActive} options={{ 1: 'Active', 0: 'Inactive' }} />
        <Field
          title={record.id ? 'Reset password' : 'Password'}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          placeholder="At least 12 characters"
          required={!record.id}
        />
        <Field
          title="Confirm password"
          name="repeat"
          type="password"
          autoComplete="new-password"
          required={!record.id}
        />
        <Notice error={action.error} />
        <Button type="submit" className="w-full" disabled={action.busy}>
          {action.busy ? 'Saving…' : 'Save account'}
        </Button>
      </form>
    </Modal>
  );
}

export function UsersPage({ checkSession, user }) {
  const state = useData('users');
  const [edit, setEdit] = useState(null);
  return (
    <section className="panel">
      <div className="bar">
        <h2>Internal users</h2>
        <Button onClick={() => setEdit({})}>
          <Plus size={17} />
          Create user
        </Button>
      </div>
      {state.data ? (
        <Table
          rows={state.data.users}
          columns={['name', 'username', 'role', 'is_active', 'last_login', 'created_at', 'updated_at', 'id']}
          titles={{ created_at: 'Created' }}
          render={{
            is_active: (r) => <Status active={r.is_active} />,
            name: (r) => (
              <button className="font-bold text-brand" onClick={() => setEdit(r)}>
                {r.name}
              </button>
            )
          }}
          action="Edit"
          onView={setEdit}
        />
      ) : (
        <Loading state={state} />
      )}
      {edit && (
        <UserEditor
          record={edit}
          close={() => setEdit(null)}
          done={() => {
            if (edit.id === user.id) checkSession();
            setEdit(null);
            state.reload();
          }}
        />
      )}
    </section>
  );
}

export function AuditPage() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);
  const state = useData(endpoint('audit', { action, page }));
  if (!state.data) return <Loading state={state} />;
  const { actions, rows, total } = state.data;
  return (
    <section className="panel">
      <div className="bar">
        <h2>Activity log · {total}</h2>
        <Select
          title="Action"
          options={{ '': 'All actions', ...Object.fromEntries(actions.map((a) => [a, pretty(a)])) }}
          value={action}
          onChange={(a) => {
            setPage(1);
            setAction(a);
          }}
        />
      </div>
      <Table
        rows={rows}
        columns={['id', 'created_at', 'operator', 'action', 'record_id', 'reason']}
        onView={setDetail}
        render={{
          action: (r) => (
            <button
              className={r.action === 'REVERSAL_REVIEW' ? 'font-bold text-rose-700' : 'font-bold text-brand'}
              onClick={() => setDetail(r)}
            >
              {pretty(r.action)}
            </button>
          )
        }}
      />
      <Pager total={total} page={page} change={setPage} />
      {detail && (
        <Modal
          title={'#' + detail.id + ' · ' + pretty(detail.action)}
          description={when(detail.created_at)}
          close={() => setDetail(null)}
        >
          <Facts
            items={[
              ['Operator', detail.operator],
              ['User ID', detail.user_id],
              ['Record ID', detail.record_id],
              ['Reason', detail.reason]
            ]}
          />
          {['previous_value', 'new_value'].map(
            (k) =>
              detail[k] != null && (
                <div className="mt-4" key={k}>
                  <h3 className="font-bold">{label(k)}</h3>
                  <pre className="mt-2 whitespace-pre-wrap break-all rounded-xl bg-canvas p-3 text-xs">
                    {JSON.stringify(JSON.parse(detail[k]), null, 2)}
                  </pre>
                </div>
              )
          )}
        </Modal>
      )}
    </section>
  );
}

function SettingsForm({ data, done }) {
  const [logo, setLogo] = useState(data.logo);
  const action = useAction();
  const rates = Object.keys(DEFAULT_RATES);
  const fileChanged = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      e.target.value = '';
      return toast.error('Choose a PNG, JPEG or WebP up to 250 KB.');
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(reader.result);
    reader.onerror = () => toast.error('Unable to read this file.');
    reader.readAsDataURL(file);
  };
  const save = (e) => {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(e.target));
    const changes = rates.filter((k) => Number(input[k]) !== data[k]);
    if (
      changes.length &&
      !window.confirm(
        'Apply these rates to future purchases only?\n' +
          changes
            .map((k) => label(k) + ' · ' + display(k, data[k]) + ' → ' + display(k, Number(input[k])))
            .join('\n')
      )
    )
      return;
    action.run(async () => {
      await request('settings', { ...input, logo, revision: data.revision, confirm: true }, 'PUT');
      toast.success('Settings updated.');
      done();
    });
  };
  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-2">
        <section className="card space-y-4">
          <h2>Business settings</h2>
          <Field title="Shop name" name="shop_name" maxLength={100} required defaultValue={data.shop_name} />
          <Field title="Business phone" name="phone" type="tel" defaultValue={data.phone} />
          <Field title="Business address" name="address" maxLength={500} defaultValue={data.address} />
          <Field
            title="Shop logo · up to 250 KB"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={fileChanged}
          />
          {logo && (
            <div className="flex gap-3">
              <img alt="Shop logo" className="h-16 w-16 object-contain" src={logo} />
              <Button variant="link" onClick={() => setLogo(null)}>
                Remove logo
              </Button>
            </div>
          )}
          <Facts
            items={[
              ['Currency', 'MMK'],
              ['Timezone', 'Asia/Yangon']
            ]}
          />
        </section>
        <section className="card space-y-4">
          <h2>Loyalty rates</h2>
          {rates.map((key) => (
            <Field
              key={key}
              title={
                label(key) +
                (key.includes('discount') || key === 'earning_threshold' ? ' (MMK)' : ' (points)')
              }
              name={key}
              inputMode="numeric"
              pattern="[1-9][0-9]*"
              maxLength={12}
              required
              defaultValue={data[key]}
            />
          ))}
          <p className="sub">
            Each purchase earns whole points on its gross amount. New points can be redeemed immediately in
            complete blocks. Rate changes apply to future transactions only.
          </p>
        </section>
      </div>
      <Notice error={action.error} />
      <Button type="submit" disabled={action.busy}>
        {action.busy ? 'Saving…' : 'Save settings'}
      </Button>
    </form>
  );
}

export function SettingsPage({ refreshContext }) {
  const state = useData('settings');
  return state.data ? <SettingsForm data={state.data} done={refreshContext} /> : <Loading state={state} />;
}
