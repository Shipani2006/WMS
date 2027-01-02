/** WMS Trans > Reports > PartyWise Purchase Report: purchases per vendor and material. View shows a table, Download gives an Excel file. */
import { daysAgo, today } from '../components/dates';
import { useEffect, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Input, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { api } from '../../../services/api';
import { blobErrorMessage, downloadFile, mastersToolsService } from '../services/mastersToolsService';
import MultiSelect from '../sheets/MultiSelect';
import '../../wms/wms.css';

const q = (n) => Number(n).toLocaleString('en-IN');
const columns = [
  { key: 'location', header: 'Location' },
  { key: 'vendorName', header: 'Vendor Name' },
  { key: 'materialGroup', header: 'Material Group' },
  { key: 'materialName', header: 'Material Name' },
  { key: 'quantity', header: 'Quantity', align: 'right', render: (r) => q(r.quantity), sortValue: (r) => r.quantity },
  { key: 'moisture', header: 'Moisture', align: 'right', render: (r) => q(r.moisture), sortValue: (r) => r.moisture },
  { key: 'total', header: 'Total(Q+M)', align: 'right', render: (r) => q(r.total), sortValue: (r) => r.total },
];
const empty = () => ({ from: daysAgo(6), to: today(), locationId: '', vendorFilter: '', vendors: [], group: '', material: '' });

export default function PartyWisePurchaseReportPage() {
  const [locations, setLocations] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [lists, setLists] = useState({ groups: [], materials: [] });
  const [form, setForm] = useState(empty);
  const [run, setRun] = useState(0);
  const [params, setParams] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const clean = () => Object.fromEntries(Object.entries({ ...form, vendors: form.vendors.join('|') }).filter(([, v]) => v));

  useEffect(() => {
    mastersToolsService.locations().then(setLocations).catch(() => {});
    api.get('/wms-trans/reports/vendors').then((r) => setVendors(r.data.data.items.map((v) => ({ value: v, label: v })))).catch(() => {});
    api.get('/wms-trans/reports/partywise/filters').then((r) => setLists(r.data.data)).catch(() => {});
  }, []);

  async function download() {
    setBusy(true); setError('');
    try { await downloadFile('/wms-trans/reports/partywise/download', clean()); } catch (e) { setError(await blobErrorMessage(e, "Couldn't download the report.")); } finally { setBusy(false); }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="PartyWise Purchase Report" subtitle="POP Report: Location, Vendor, Material Group, Quantity and Moisture (kg) per vendor (used for the Point-of-Purchase check against Zoho Books)" />
      <Card>
        {error && <Alert tone="danger">{error}</Alert>}
        <form onSubmit={(e) => { e.preventDefault(); setError(''); setRun((n) => n + 1); setParams(clean()); }} style={{ display: 'grid', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
          <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
            <Input label="From date" type="date" value={form.from} onChange={set('from')} />
            <Input label="To Date" type="date" value={form.to} onChange={set('to')} />
            <Select label="Location" value={form.locationId} onChange={set('locationId')} placeholder="All" clearable options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
            <Select label="Vendor Filter" value={form.vendorFilter} onChange={set('vendorFilter')} placeholder="All" clearable options={[{ value: 'with', label: 'Vendor by Code/Name' }, { value: 'without', label: 'Without Vendor Code' }]} />
            <MultiSelect id="pw-vendor" label="Vendor" options={vendors} value={form.vendors} onChange={(v) => setForm((f) => ({ ...f, vendors: v }))} limit={100} allBox={false} />
            <Select label="Group Name" value={form.group} onChange={set('group')} placeholder="All" clearable options={lists.groups.map((g) => ({ value: g, label: g }))} />
            <Select label="Material Name" value={form.material} onChange={set('material')} placeholder="All" clearable options={lists.materials.map((m) => ({ value: m, label: m }))} />
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <Button type="submit">View</Button>
            <Button type="button" variant="secondary" onClick={download} loading={busy}>Download</Button>
            <Button type="button" variant="ghost" onClick={() => { setForm(empty()); setParams(null); setError(''); }}>Clear</Button>
          </div>
        </form>
        {params && <DataTable key={run} endpoint="/wms-trans/reports/partywise" dataKey="items" columns={columns} params={params} exportTitle="PartyWise Purchase Report" exportExcel={false} defaultPageSize={25} emptyMessage="No Records Found." />}
        {!params && (
          <EmptyState icon={SearchIcon} title="No report yet"
            description="Choose your dates and any other filters above, then run the report." />
        )}
      </Card>
    </div>
  );
}
