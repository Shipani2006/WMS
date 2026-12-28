/** WMS Trans > Masters > Group Item Mapping: put an item (from Item Master) into a group. */
import { useEffect, useState } from 'react';
import { Alert, Button, Card, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { useAuth } from '../../../context/AuthContext';
import { getErrorMessage } from '../../../services/api';
import { DeleteMapping, EditMapping, toOptions } from '../components/GroupItemActions';
import { GROUP_ITEMS_ENDPOINT, groupItemService } from '../services/groupItemService';

const CAN_CHANGE = ['admin', 'head'];
const EMPTY = { groupId: '', itemId: '' };

export default function GroupItemMappingPage() {
  const { user } = useAuth();
  const canChange = CAN_CHANGE.includes(user?.role);
  const [groups, setGroups] = useState([]);
  const [items, setItems] = useState([]); // the Item Master
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0); // changing it makes the table load again

  useEffect(() => {
    Promise.all([groupItemService.groups(), groupItemService.items()])
      .then(([g, i]) => { setGroups(g); setItems(i); })
      .catch((e) => setError(getErrorMessage(e, "Couldn't load the groups and items.")));
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const clear = () => { setForm(EMPTY); setErrors({}); setError(''); setSaved(''); };

  async function submit(e) {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(''); setErrors({});
    try {
      const m = await groupItemService.create(form);
      setForm(EMPTY);
      setSaved(`${m.materialName} added to ${m.groupName}.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't add the mapping."));
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    { key: 'groupName', header: 'Group Name' },
    { key: 'materialName', header: 'Material Name' },
    ...(canChange ? [
      { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <EditMapping row={row} groups={groups} items={items} onDone={reload} /> },
      { key: 'delete', header: 'Delete', sortable: false, render: (row, { reload }) => <DeleteMapping row={row} onDone={reload} /> },
    ] : []),
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Group Item Master" subtitle="Which item belongs to which group" />
      <Card>
        {canChange && (
          <form onSubmit={submit} noValidate style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-end', marginBottom: 'var(--space-4)' }}>
            <div style={{ flex: '1 1 220px', maxWidth: 300 }}>
              <Select label="Group Name" value={form.groupId} onChange={set('groupId')} error={errors.groupId} placeholder="Select" options={toOptions(groups)} />
            </div>
            <div style={{ flex: '1 1 260px', maxWidth: 340 }}>
              <Select label="Item Name" value={form.itemId} onChange={set('itemId')} error={errors.itemId} placeholder="Select" options={toOptions(items)} />
            </div>
            <Button type="submit" loading={saving}>Submit</Button>
            <Button type="button" variant="secondary" onClick={clear} disabled={saving}>Clear</Button>
          </form>
        )}
        {error && !Object.keys(errors).length && <Alert tone="danger">{error}</Alert>}
        {saved && <Alert tone="success">{saved}</Alert>}
        <DataTable endpoint={GROUP_ITEMS_ENDPOINT} dataKey="items" columns={columns} params={{ v: version }} />
      </Card>
    </div>
  );
}
