/** Filter bar of the bill reports: dates, location, bill no, vehicle no. Calls onSearch(params) with the non-empty values. */
import { useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Button, Input, Select } from '../../../components/ui-kit';
import { mastersToolsService } from '../services/mastersToolsService';
import { daysAgo, today } from './dates';
import './ReportFilters.css';


export default function ReportFilters({ onSearch, loading, vehicleFirst = false, downloadOnly = false, onDownload, downloading }) {
  const [locations, setLocations] = useState([]);
  const { user } = useAuth();
  const [form, setForm] = useState({ from: daysAgo(3), to: today(), locationId: '', billNo: '', vehicleNo: '' });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  useEffect(() => { mastersToolsService.locations().then(setLocations).catch(() => setLocations([])); }, []);
  const filled = () => Object.fromEntries(Object.entries(form).filter(([, v]) => v));
  const submit = (e) => { e.preventDefault(); onSearch(filled()); };
  const bill = <Input key="b" label="Bill No" value={form.billNo} onChange={set('billNo')} placeholder="Bill No" autoComplete="off" />;
  const veh = <Input key="v" label="Vehicle no" value={form.vehicleNo} onChange={set('vehicleNo')} placeholder="Vehicle No" autoComplete="off" />;
  return (
    <form className="rfilter" onSubmit={submit}>
      <div className="rfilter__fields">
        <Input label="From date" type="date" value={form.from} onChange={set('from')} />
        <Input label="To Date" type="date" value={form.to} onChange={set('to')} />
        {user?.role !== 'godown' && <Select label="Location" value={form.locationId} onChange={set('locationId')} placeholder="All" clearable options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />}
        {vehicleFirst ? [veh, bill] : [bill, veh]}
      </div>
      <div className="rfilter__actions"><Button type="submit" loading={loading}>{downloadOnly ? 'Download' : 'Search'}</Button>
        {onDownload && <Button type="button" variant="secondary" onClick={() => onDownload(filled())} loading={downloading}>Download</Button>}
      </div>
    </form>
  );
}
