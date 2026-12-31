/** WMS Trans > Masters > Update Bill No: find a bill and correct its bill number. */
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Alert, Button, Card, Input, Modal, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { getErrorMessage } from '../../../services/api';
import BillSearch, { toParams } from '../components/BillSearch';
import { BILLS_ENDPOINT, mastersToolsService } from '../services/mastersToolsService';

/** A stored time -> the value of a date-and-time box, in this computer's time. */
const toBox = (v) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromBox = (v) => (v ? new Date(v).toISOString() : '');

function EditBillNo({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [billNo, setBillNo] = useState('');
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const imported = row.id >= 2_000_000_000; // bills of the old system have no times here
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await mastersToolsService.updateBillNo(row.id, { billNo, inTime: fromBox(inTime), outTime: fromBox(outTime) });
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
      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setBillNo(row.billNo); setInTime(toBox(row.inTime)); setOutTime(toBox(row.outTime)); setErrors({}); setError(''); setOpen(true); }}>Edit</Button>
      {open && (
        <Modal title={`Edit bill ${row.billNo}`} size="sm" onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && !errors.billNo && !errors.inTime && !errors.outTime && <Alert tone="danger">{error}</Alert>}
          <Input label="Invoice No" value={billNo} onChange={(e) => setBillNo(e.target.value)} error={errors.billNo} autoComplete="off" />
          {!imported && (
            <>
              <Input label="Empty In Time" type="datetime-local" value={inTime} onChange={(e) => setInTime(e.target.value)} error={errors.inTime} />
              <Input label="Load Out Time" type="datetime-local" value={outTime} onChange={(e) => setOutTime(e.target.value)} error={errors.outTime} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}

export default function UpdateBillNoPage() {
  const [params, setParams] = useState(null); // nothing is listed until Search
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
      <PageHeader title="Update Bill No" subtitle="Correct the bill number and in / out times of a bill" />
      <Card>
        <BillSearch onSearch={(f) => { setRun((n) => n + 1); setParams(toParams(f)); }} />
        {params && <DataTable key={run} endpoint={BILLS_ENDPOINT} dataKey="items" columns={columns} params={params} />}
      </Card>
    </div>
  );
}
