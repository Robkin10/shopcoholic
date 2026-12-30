import { request } from '../api';
import { Modal, Field, useAction, Notice } from './Common';
import { Button } from './ui/button';

export default function NewCustomerDrawer({ record, onClose, onCreated }) {
  const action = useAction();
  const submit = (e) => {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(e.target));
    action.run(async () => {
      const { customer } = await request(
        record ? 'customers/' + record.id : 'customers',
        input,
        record ? 'PUT' : 'POST'
      );
      onCreated(customer);
    });
  };
  return (
    <Modal
      title={record ? 'Edit customer' : 'Register customer'}
      description={record?.customer_code || 'A customer ID will be assigned automatically.'}
      close={onClose}
    >
      <form className="space-y-4" onSubmit={submit}>
        <Field title="Full name" name="name" defaultValue={record?.name} maxLength={120} required />
        <Field
          title="Phone number"
          name="phone"
          defaultValue={record?.phone}
          placeholder="09 or +95"
          type="tel"
          inputMode="tel"
          maxLength={24}
          required
        />
        <Field title="Birthday" name="birthday" type="date" defaultValue={record?.birthday} />
        <Field
          title="Address"
          name="address"
          placeholder="Optional"
          defaultValue={record?.address}
          maxLength={500}
        />
        <Field title="Remarks">
          <textarea
            className="field"
            name="remarks"
            placeholder="Optional"
            defaultValue={record?.remarks}
            maxLength={1000}
          />
        </Field>
        <Notice error={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy}>
            {action.busy ? 'Saving…' : record ? 'Save changes' : 'Create customer'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
