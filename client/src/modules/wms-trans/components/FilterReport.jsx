/**
 * A report page made of filters and a table: Search sends the filters to `endpoint` and DataTable shows the rows.
 * filters: [{ key, label, type: 'date' | 'location' | 'text' | 'select', options?: [string], initial? }]
 * Filter values that are empty are not sent.
 */
import { useEffect, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { Button, Card, EmptyState, Input, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { mastersToolsService } from '../services/mastersToolsService';
import { daysAgo } from './dates';
import './ReportFilters.css';


export default function FilterReport({ title, subtitle, endpoint, columns, filters, autoSearch = false }) {
  const [locations, setLocations] = useState([]);
  const { user } = useAuth();
  // a godown user only ever gets their own location from the server, so no choice is offered
  const shownFilters = user?.role === 'godown' ? filters.filter((f) => f.type !== 'location') : filters;
  const [form, setForm] = useState(() => Object.fromEntries(filters.map((f) => [f.key, f.type === 'date' ? (f.key === 'from' ? daysAgo(3) : daysAgo(0)) : ''])));
  const [params, setParams] = useState(autoSearch ? {} : null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  useEffect(() => { if (filters.some((f) => f.type === 'location')) mastersToolsService.locations().then(setLocations).catch(() => setLocations([])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [run, setRun] = useState(0);
  const submit = (e) => { e.preventDefault(); setRun((n) => n + 1); setParams(Object.fromEntries(Object.entries(form).filter(([, v]) => v))); };

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title={title} subtitle={subtitle} />
      <Card>
        <form className="rfilter" onSubmit={submit}>
          <div className="rfilter__fields">
            {shownFilters.map((f) => {
              if (f.type === 'date') return <Input key={f.key} label={f.label} type="date" value={form[f.key]} onChange={set(f.key)} />;
              if (f.type === 'location') return <Select key={f.key} label={f.label} value={form[f.key]} onChange={set(f.key)} placeholder="All" clearable options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />;
              if (f.type === 'select') return <Select key={f.key} label={f.label} value={form[f.key]} onChange={set(f.key)} placeholder="All" clearable options={(f.options || []).map((o) => ({ value: o, label: o }))} />;
              return <Input key={f.key} label={f.label} value={form[f.key]} onChange={set(f.key)} placeholder={f.label} autoComplete="off" />;
            })}
          </div>
          <div className="rfilter__actions"><Button type="submit">Search</Button></div>
        </form>
        {params
          ? <DataTable key={run} endpoint={endpoint} dataKey="items" columns={columns} params={params} exportTitle={title} defaultPageSize={25} emptyMessage="No records found for these filters." />
          : (
            <EmptyState
              icon={SearchIcon}
              title="No report yet"
              description="Choose your dates and any other filters above, then run the report." />
          )}
      </Card>
    </div>
  );
}
