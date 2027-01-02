/** WMS Trans > Reports > Activity Report (Material Rate): the rate of each material on each bill, and whether it was adjusted. */
import { useEffect, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { Button, Card, EmptyState, Input, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { api } from '../../../services/api';
import { mastersToolsService } from '../services/mastersToolsService';
import { daysAgo, today } from '../components/dates';
import MultiSelect from '../sheets/MultiSelect';
import '../../wms/wms.css';
import '../components/ReportFilters.css';

const n = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const number = (key, header) => ({ key, header, align: 'right', render: (r) => n(r[key]), sortValue: (r) => r[key] });
// the old report's columns, in its order
const columns = [
  { key: 'billNo', header: 'Bill Number' },
  { key: 'locationName', header: 'Location Name' },
  { key: 'vendorName', header: 'Vendor Name' },
  { key: 'materialName', header: 'Material Name' },
  number('materialWeight', 'Material Weight'),
  number('rate', 'Rate'),
  number('rateAdjust', 'Rate Adjust'),
  number('finalRate', 'Final Rate'),
  { key: 'userName', header: 'User Name' },
  { key: 'billedAt', header: 'Date & Time', sortValue: (r) => r.sortAt },
];
const empty = () => ({ from: daysAgo(3), to: today(), locations: [], vendorFilter: '', vendors: [], materials: [], billNo: '', rateFilter: '' });

export default function RateActivityReportPage() {
  const [locations, setLocations] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [form, setForm] = useState(empty);
  const [run, setRun] = useState(0);
  const [params, setParams] = useState(null);
  const put = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const set = (k) => (e) => put(k, e.target.value);

  useEffect(() => {
    mastersToolsService.locations().then(setLocations).catch(() => {});
    api.get('/wms-trans/reports/rate-activity/filters').then((r) => setMaterials(r.data.data.materials)).catch(() => {});
    api.get('/wms-trans/reports/vendors').then((r) => setVendors(r.data.data.items.map((v) => ({ value: v, label: v })))).catch(() => {});
  }, []);

  function submit(e) {
    e.preventDefault();
    const { locations: locs, materials: mats, vendors: picks, ...rest } = form;
    // nothing ticked and everything ticked both mean "no filter"
    const picked = (list, total) => (list.length && list.length < total ? list.join('|') : '');
    const all = { ...rest, locationIds: picked(locs, locations.length), materials: picked(mats, materials.length), vendors: picks.join('|') };
    setRun((v) => v + 1);
    setParams(Object.fromEntries(Object.entries(all).filter(([, v]) => v)));
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Activity Report (Material Rate)" subtitle="The rate of each material on each bill, and whether it was adjusted at the weighbridge" />
      <Card>
        <form className="rfilter" onSubmit={submit}>
          <div className="rfilter__fields">
            <Input label="From date" type="date" value={form.from} onChange={set('from')} />
            <Input label="To Date" type="date" value={form.to} onChange={set('to')} />
            <MultiSelect id="ra-loc" label="Location" options={locations.map((l) => ({ value: String(l.id), label: l.name }))} value={form.locations} onChange={(v) => put('locations', v)} />
            <Select label="Vendor Filter" value={form.vendorFilter} onChange={set('vendorFilter')} placeholder="All" clearable options={[{ value: 'with', label: 'Vendor by Code/Name' }, { value: 'without', label: 'Without Vendor Code' }]} />
            <MultiSelect id="ra-vendor" label="Vendor" options={vendors} value={form.vendors} onChange={(v) => put('vendors', v)} limit={100} allBox={false} />
            <MultiSelect id="ra-mat" label="Material Name" options={materials.map((m) => ({ value: m, label: m }))} value={form.materials} onChange={(v) => put('materials', v)} />
            <Input label="Bill No" value={form.billNo} onChange={set('billNo')} placeholder="Bill No" autoComplete="off" />
            <Select label="Rate Filter" value={form.rateFilter} onChange={set('rateFilter')} placeholder="All" clearable options={[{ value: 'changed', label: 'Changed' }, { value: 'unchanged', label: 'Unchanged' }]} />
          </div>
          <div className="rfilter__actions"><Button type="submit">Report View</Button></div>
        </form>
        {params
          ? <DataTable key={run} endpoint="/wms-trans/reports/rate-activity" dataKey="items" columns={columns} params={params} exportTitle="Activity Report (Material Rate)" defaultPageSize={25} emptyMessage="No records found for these filters." />
          : <EmptyState icon={SearchIcon} title="No report yet" description="Choose your dates and any other filters above, then run the report." />}
      </Card>
    </div>
  );
}
