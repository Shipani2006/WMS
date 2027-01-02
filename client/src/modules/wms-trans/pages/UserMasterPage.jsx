/** WMS Trans > Setting > User Master: add a WMS user, and list / edit / delete the existing ones. */
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { getErrorMessage } from '../../../services/api';
import { DeleteUser, EditUser, STATUS_OPTIONS } from '../components/UserActions';
import { USER_MASTER_ENDPOINT, userMasterService } from '../services/userMasterService';

const EMPTY = { userName: '', password: '', locationId: '', status: 'Active' };

export default function UserMasterPage() {
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0); // changing it makes the table load again

  useEffect(() => { userMasterService.locations().then(setLocations).catch((e) => setError(getErrorMessage(e, "Couldn't load the locations."))); }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const clear = () => { setForm(EMPTY); setErrors({}); setError(''); setSaved(''); };

  async function submit(e) {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(''); setErrors({});
    try {
      const user = await userMasterService.create(form);
      setForm(EMPTY);
      setSaved(`User ${user.userName} added.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't add the user."));
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    { key: 'userName', header: 'User Name' },
    { key: 'locationName', header: 'Location Name' },
    // empty for an account made before passwords were kept: Edit and set one to see it here
    { key: 'password', header: 'Password', sortable: false },
    { key: 'status', header: 'Status' },
    { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <EditUser row={row} locations={locations} onDone={reload} /> },
    { key: 'delete', header: 'Delete', sortable: false, render: (row, { reload }) => <DeleteUser row={row} onDone={reload} /> },
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-6)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div>
        <PageHeader title="Insert New User" subtitle="Add a person who uses WMS at a location" />
        <Card>
          <form onSubmit={submit} noValidate style={{ display: 'grid', gap: 'var(--space-4)' }}>
            {error && <Alert tone="danger">{error}</Alert>}
            {saved && <Alert tone="success">{saved}</Alert>}
            <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
              <Input label="User Name *" value={form.userName} onChange={set('userName')} error={errors.userName} autoComplete="off" />
              <Input label="Password *" hint="8+ characters with a letter and a digit" value={form.password} onChange={set('password')} error={errors.password} autoComplete="new-password" />
              <Select label="Location *" value={form.locationId} onChange={set('locationId')} error={errors.locationId} placeholder="Select"
                options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
              <Select label="Status" value={form.status} onChange={set('status')} error={errors.status} options={STATUS_OPTIONS} />
            </div>
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <Button type="submit" loading={saving}>Submit</Button>
              <Button type="button" variant="secondary" onClick={clear} disabled={saving}>Clear</Button>
            </div>
          </form>
        </Card>
      </div>

      <div>
        <PageHeader title="User Details" subtitle="Users of WMS and the location they work at" />
        <Card>
          <DataTable endpoint={USER_MASTER_ENDPOINT} dataKey="items" columns={columns} params={{ v: version }} />
        </Card>
      </div>
    </div>
  );
}
