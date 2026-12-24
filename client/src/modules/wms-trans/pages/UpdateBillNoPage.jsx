/** WMS Trans > Masters > Update Bill No: find a bill and correct its bill number. */
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Alert, Button, Card, Input, Modal, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { getErrorMessage } from '../../../services/api';
import BillSearch, { toParams } from '../components/BillSearch';
import { BILLS_ENDPOINT, mastersToolsService } from '../services/mastersToolsService';

function EditBillNo({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [billNo, setBillNo] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await mastersToolsService.updateBillNo(row.id, billNo);
      setOpen(false);
      onDone();
    } catch (e) {
      setErrors(e.response?.data?.data?.errors || {});
      setError(getErrorMessage(e, "Couldn't change the bill no."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setBillNo(row.billNo); setErrors({}); setError(''); setOpen(true); }}>Edit</Button>
      {open && (
        <Modal title={`Edit bill ${row.billNo}`} size="sm" onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && !errors.billNo && <Alert tone="danger">{error}</Alert>}
          <Input label="Bill No" value={billNo} onChange={(e) => setBillNo(e.target.value)} error={errors.billNo} autoComplete="off" />
        </Modal>
      )}
    </>
  );
}

export default function UpdateBillNoPage() {
  const [params, setParams] = useState({});
  const [run, setRun] = useState(0);
  const columns = [
    { key: 'billNo', header: 'Bill No' },
    { key: 'billDate', header: 'Date' },
    { key: 'vehicleNo', header: 'Vehicle No' },
    { key: 'transactionType', header: 'Type' },
    { key: 'partyName', header: 'Party' },
    { key: 'status', header: 'Status' },
    { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <EditBillNo row={row} onDone={reload} /> },
  ];
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Update Bill No" subtitle="Correct the bill number of a bill. The latest 1,000 bills are listed; use the filters to find older ones." />
      <Card>
        <BillSearch onSearch={(f) => { setRun((n) => n + 1); setParams(toParams(f)); }} />
        <DataTable key={run} endpoint={BILLS_ENDPOINT} dataKey="items" columns={columns} params={params} />
      </Card>
    </div>
  );
}
