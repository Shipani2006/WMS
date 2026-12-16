/** The search form of Update Bill Status and Update Bill No: dates, bill no, vehicle no. Gives the filters to `onSearch`. */
import { useState } from 'react';
import { Button, Input } from '../../../components/ui-kit';

const EMPTY = { from: '', to: '', billNo: '', vehicleNo: '' };

export default function BillSearch({ onSearch }) {
  const [form, setForm] = useState(EMPTY);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = (e) => { e.preventDefault(); onSearch(form); };
  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))' }}>
        <Input label="From date" type="date" value={form.from} onChange={set('from')} />
        <Input label="To Date" type="date" value={form.to} onChange={set('to')} />
        <Input label="Bill No" value={form.billNo} onChange={set('billNo')} placeholder="Bill No" autoComplete="off" />
        <Input label="Vehicle no" value={form.vehicleNo} onChange={set('vehicleNo')} placeholder="Vehicle No" autoComplete="off" />
      </div>
      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <Button type="submit">Search</Button>
        <Button type="button" variant="secondary" onClick={() => { setForm(EMPTY); onSearch(EMPTY); }}>Clear</Button>
      </div>
    </form>
  );
}

/** Empty filters are dropped, so the server only gets what was typed. */
export const toParams = (f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v));
