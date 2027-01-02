/** The search form of Update Bill Status and Update Bill No: dates, bill no, vehicle no. Gives the filters to `onSearch`. */
import { useEffect, useState } from 'react';
import { Button, Input, Select } from '../../../components/ui-kit';
import { mastersToolsService } from '../services/mastersToolsService';

const EMPTY = { from: '', to: '', locationId: '', billNo: '', vehicleNo: '' };

export default function BillSearch({ onSearch }) {
  const [form, setForm] = useState(EMPTY);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const [errors, setErrors] = useState({});
  const [locations, setLocations] = useState([]);
  useEffect(() => { mastersToolsService.locations().then(setLocations).catch(() => setLocations([])); }, []);

  // as on the old screen: dates and location are asked for before anything is listed
  const submit = (e) => {
    e.preventDefault();
    const missing = {};
    if (!form.from) missing.from = 'Please select From Date';
    if (!form.to) missing.to = 'Please select To Date';
    if (!form.locationId) missing.locationId = 'Please select location';
    setErrors(missing);
    if (!Object.keys(missing).length) onSearch(form);
  };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
        <Input label="From date" type="date" value={form.from} onChange={set('from')} error={errors.from} />
        <Input label="To Date" type="date" value={form.to} onChange={set('to')} error={errors.to} />
        <Select label="Location" value={form.locationId} onChange={set('locationId')} error={errors.locationId} placeholder="--Select--"
          options={[{ value: 'all', label: 'All' }, ...locations.map((l) => ({ value: String(l.id), label: l.name }))]} />
        <Input label="Bill No" value={form.billNo} onChange={set('billNo')} placeholder="Bill No" autoComplete="off" />
        <Input label="Vehicle no" value={form.vehicleNo} onChange={set('vehicleNo')} placeholder="Vehicle No" autoComplete="off" />
      </div>
      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <Button type="submit">Search</Button>
        <Button type="button" variant="secondary" onClick={() => { setForm(EMPTY); setErrors({}); onSearch(null); }}>Clear</Button>
      </div>
    </form>
  );
}

/** Empty filters are dropped, so the server only gets what was typed. */
export const toParams = (f) => f && Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== 'all'));
