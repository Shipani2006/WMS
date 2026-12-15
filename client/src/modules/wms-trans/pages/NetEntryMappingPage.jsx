/** WMS Trans > Masters > NetEntry Mapping: the items (from Item Master) that are weighed with a net entry. */
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Alert, Button, Card, Modal, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { useAuth } from '../../../context/AuthContext';
import { getErrorMessage } from '../../../services/api';
import { NET_ENTRY_ENDPOINT, netEntryService } from '../services/netEntryService';

const CAN_CHANGE = ['admin', 'head'];

function DeleteNetEntry({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await netEntryService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't remove the item."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Remove item" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Remove <strong>{row.materialName}</strong> from the NetEntry mapping?</p>
        </Modal>
      )}
    </>
  );
}

export default function NetEntryMappingPage() {
  const { user } = useAuth();
  const canChange = CAN_CHANGE.includes(user?.role);
  const [items, setItems] = useState([]); // the Item Master
  const [itemId, setItemId] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0); // changing it makes the table load again

  useEffect(() => { netEntryService.items().then(setItems).catch((e) => setError(getErrorMessage(e, "Couldn't load the items."))); }, []);

  const clear = () => { setItemId(''); setErrors({}); setError(''); setSaved(''); };

  async function submit(e) {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(''); setErrors({});
    try {
      const n = await netEntryService.create({ itemId });
      setItemId('');
      setSaved(`${n.materialName} added.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't add the item."));
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    { key: 'materialName', header: 'Material Name' },
    ...(canChange ? [{ key: 'delete', header: 'Action', sortable: false, render: (row, { reload }) => <DeleteNetEntry row={row} onDone={reload} /> }] : []),
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="NetEntry Material Mapping" subtitle="Items weighed with a net entry" />
      <Card>
        {canChange && (
          <form onSubmit={submit} noValidate style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-end', marginBottom: 'var(--space-4)' }}>
            <div style={{ flex: '1 1 260px', maxWidth: 340 }}>
              <Select label="Item Name" value={itemId} onChange={(e) => setItemId(e.target.value)} error={errors.itemId} placeholder="Select"
                options={items.map((i) => ({ value: String(i.id), label: i.name }))} />
            </div>
            <Button type="submit" loading={saving}>Submit</Button>
            <Button type="button" variant="secondary" onClick={clear} disabled={saving}>Clear</Button>
          </form>
        )}
        {error && !errors.itemId && <Alert tone="danger">{error}</Alert>}
        {saved && <Alert tone="success">{saved}</Alert>}
        <DataTable endpoint={NET_ENTRY_ENDPOINT} dataKey="items" columns={columns} params={{ v: version }} />
      </Card>
    </div>
  );
}
