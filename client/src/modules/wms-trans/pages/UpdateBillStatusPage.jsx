/** WMS Trans > Masters > Update Bill Status: find bills and Revoke the selected ones (confirmed -> finished). */
import { useState } from 'react';
import { Alert, Button, Card, Modal, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { getErrorMessage } from '../../../services/api';
import BillSearch, { toParams } from '../components/BillSearch';
import { BILLS_ENDPOINT, mastersToolsService } from '../services/mastersToolsService';

export default function UpdateBillStatusPage() {
  const [params, setParams] = useState({});
  const [run, setRun] = useState(0);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState(() => new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function revoke() {
    setBusy(true); setError('');
    try {
      const out = await mastersToolsService.revokeBills([...selected]);
      setConfirm(false); setSelected(new Set()); setVersion((v) => v + 1);
      setMessage(`${out.revoked} bill(s) revoked${out.skipped ? `, ${out.skipped} skipped (not confirmed)` : ''}.`);
    } catch (e) {
      setError(getErrorMessage(e, "Couldn't revoke the bills."));
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'select', header: '', sortable: false, render: (row) => <input type="checkbox" aria-label={`Select ${row.billNo}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} /> },
    { key: 'billNo', header: 'Bill No' },
    { key: 'billDate', header: 'Date' },
    { key: 'vehicleNo', header: 'Vehicle No' },
    { key: 'transactionType', header: 'Type' },
    { key: 'partyName', header: 'Party' },
    { key: 'status', header: 'Status' },
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Update Bill Status" subtitle="Revoke confirmed bills so they are open (finished) again. The latest 1,000 bills are listed; use the filters to find older ones." />
      <Card>
        <BillSearch onSearch={(f) => { setRun((n) => n + 1); setParams(toParams(f)); setSelected(new Set()); setMessage(''); }} />
        {error && <Alert tone="danger">{error}</Alert>}
        {message && <Alert tone="success">{message}</Alert>}
        <div style={{ marginBottom: 'var(--space-3)' }}>
          <Button variant="danger" disabled={!selected.size} onClick={() => setConfirm(true)}>Revoke Selected{selected.size ? ` (${selected.size})` : ''}</Button>
        </div>
        <DataTable key={run} endpoint={BILLS_ENDPOINT} dataKey="items" columns={columns} params={{ ...params, v: version }} />
      </Card>
      {confirm && (
        <Modal title="Revoke bills" size="sm" onClose={busy ? undefined : () => setConfirm(false)}
          footer={<><Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={revoke} loading={busy}>Revoke</Button></>}>
          <p>Revoke {selected.size} selected bill(s)? Confirmed bills go back to <strong>finished</strong>. Bills that are not confirmed are left as they are.</p>
        </Modal>
      )}
    </div>
  );
}
