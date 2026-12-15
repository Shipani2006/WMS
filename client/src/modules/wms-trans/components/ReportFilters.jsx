/** Filter bar of the bill reports: dates, location, bill no, vehicle no. Calls onSearch(params) with the non-empty values. */
import { useEffect, useState } from 'react';
import { Button, Input, Select } from '../../../components/ui-kit';
import { mastersToolsService } from '../services/mastersToolsService';

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

export default function ReportFilters({ onSearch, loading, vehicleFirst = false, downloadOnly = false }) {
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState({ from: daysAgo(3), to: today(), locationId: '', billNo: '', vehicleNo: '' });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  useEffect(() => { mastersToolsService.locations().then(setLocations).catch(() => setLocations([])); }, []);
  const submit = (e) => { e.preventDefault(); onSearch(Object.fromEntries(Object.entries(form).filter(([, v]) => v))); };
  const bill = <Input key="b" label="Bill No" value={form.billNo} onChange={set('billNo')} placeholder="Bill No" autoComplete="off" />;
  const veh = <Input key="v" label="Vehicle no" value={form.vehicleNo} onChange={set('vehicleNo')} placeholder="Vehicle No" autoComplete="off" />;
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
        <Input label="From date" type="date" value={form.from} onChange={set('from')} />
        <Input label="To Date" type="date" value={form.to} onChange={set('to')} />
        <Select label="Location" value={form.locationId} onChange={set('locationId')} placeholder="All" options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
        {vehicleFirst ? [veh, bill] : [bill, veh]}
      </div>
      <div><Button type="submit" loading={loading}>{downloadOnly ? 'Download' : 'Search'}</Button></div>
    </form>
  );
}
