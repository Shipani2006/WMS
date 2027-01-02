/** WMS Trans > Reports > Delete Bale: bales in stock (not billed yet) of a branch, each with a Delete button. */
import { daysAgo, today } from '../components/dates';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Alert, Button, Card, Input, Modal, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { api, getErrorMessage } from '../../../services/api';
import { useEffect } from 'react';
import { mastersToolsService } from '../services/mastersToolsService';
import { useRemoteOptions } from '../components/useRemoteOptions';

const w = (n) => Number(n).toLocaleString('en-IN');

function DeleteButton({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  async function remove() {
    if (reason.trim().length < 5) { setError('Enter the reason for deleting the bale (at least 5 characters).'); return; }
    setBusy(true); setError('');
    try { await api.delete(`/wms-trans/delete-bale/${row.id}`, { data: { reason: reason.trim() } }); setOpen(false); onDone(); } catch (e) { setError(getErrorMessage(e, "Couldn't delete the bale.")); } finally { setBusy(false); }
  }
  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setReason(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Are you sure?" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy} disabled={reason.trim().length < 5}>Confirm</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Delete bale <strong>{row.baleNo}</strong> ({row.materialName}, {w(row.weight)} kg)? Once deleted it will not be recovered.</p>
          <Input label="Reason for deleting (required)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          <p style={{ fontSize: 12, opacity: 0.7, marginTop: 6 }}>The reason is saved in the Activity Log with your name.</p>
        </Modal>
      )}
    </>
  );
}

export default function DeleteBalePage() {
  const [locations, setLocations] = useState([]);
  const materials = useRemoteOptions('/wms-trans/delete-bale/materials', (d) => d.items);
  const [form, setForm] = useState({ from: daysAgo(29), to: today(), locationId: '', material: '' });
  const [params, setParams] = useState(null);
  const [run, setRun] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => { mastersToolsService.locations().then(setLocations).catch(() => {}); }, []);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const columns = [
    { key: 'baleNo', header: 'Bale No', sortValue: (r) => Number(r.baleNo) || 0 },
    { key: 'baleDate', header: 'Bale Date', sortValue: (r) => String(r.baleDate || '').replace(/^(\d\d)-(\d\d)-(\d{4})/, '$3$2$1') },
    { key: 'weight', header: 'Weight', align: 'right', render: (r) => w(r.weight), sortValue: (r) => r.weight },
    { key: 'materialName', header: 'Material Name' },
    { key: 'location', header: 'Location' },
    { key: 'delete', header: '', sortable: false, render: (r, { reload }) => <DeleteButton row={r} onDone={reload} /> },
  ];
  function search(e) {
    e.preventDefault();
    if (!form.locationId) { setError('Please select branch'); return; }
    setError(''); setRun((n) => n + 1); setParams(Object.fromEntries(Object.entries(form).filter(([, v]) => v)));
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Delete Bale" subtitle="Bales in stock that are not billed yet" />
      <Card>
        <form onSubmit={search} style={{ display: 'grid', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
          <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
            <Input label="From Date" type="date" value={form.from} onChange={set('from')} />
            <Input label="To Date" type="date" value={form.to} onChange={set('to')} />
            <Select label="Branch Filter" value={form.locationId} onChange={set('locationId')} error={error} placeholder="Please select branch" options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
            <Select label="Material Name" value={form.material} onChange={set('material')} placeholder="All" clearable options={materials.map((m) => ({ value: m, label: m }))} />
          </div>
          <div><Button type="submit">Search</Button></div>
        </form>
        {params && <DataTable key={run} endpoint="/wms-trans/delete-bale" dataKey="items" columns={columns} params={params} defaultPageSize={25} emptyMessage="No bales found." />}
      </Card>
    </div>
  );
}
