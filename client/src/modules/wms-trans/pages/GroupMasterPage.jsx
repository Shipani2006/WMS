/** WMS Trans > Masters > Group Master: create material groups, list / rename / delete them. */
import { useState } from 'react';
import { Alert, Button, Card, Input, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { useAuth } from '../../../context/AuthContext';
import { getErrorMessage } from '../../../services/api';
import { DeleteGroup, EditGroup } from '../components/GroupActions';
import { GROUPS_ENDPOINT, groupMasterService } from '../services/groupMasterService';

const CAN_CHANGE = ['admin', 'head'];

export default function GroupMasterPage() {
  const { user } = useAuth();
  const canChange = CAN_CHANGE.includes(user?.role);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0); // changing it makes the table load again

  const clear = () => { setName(''); setErrors({}); setError(''); setSaved(''); };

  async function create(e) {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(''); setErrors({});
    try {
      const g = await groupMasterService.create({ name });
      setName('');
      setSaved(`Group ${g.name} created.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't create the group."));
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    { key: 'name', header: 'Group Name' },
    ...(canChange ? [
      { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <EditGroup row={row} onDone={reload} /> },
      { key: 'delete', header: 'Delete', sortable: false, render: (row, { reload }) => <DeleteGroup row={row} onDone={reload} /> },
    ] : []),
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Group Master" subtitle="Material groups" />
      <Card>
        {canChange && (
          <form onSubmit={create} noValidate style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-end', marginBottom: 'var(--space-4)' }}>
            <div style={{ flex: '1 1 260px', maxWidth: 360 }}>
              <Input label="Group Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
            </div>
            <Button type="submit" loading={saving}>Create</Button>
            <Button type="button" variant="secondary" onClick={clear} disabled={saving}>Clear</Button>
          </form>
        )}
        {error && !errors.name && <Alert tone="danger">{error}</Alert>}
        {saved && <Alert tone="success">{saved}</Alert>}
        <DataTable endpoint={GROUPS_ENDPOINT} dataKey="items" columns={columns} params={{ v: version }} />
      </Card>
    </div>
  );
}
