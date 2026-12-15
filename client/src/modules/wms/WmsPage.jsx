/**
 * WMS (warehouse) module. One screen with four tabs: Entry, Transactions, Stock, Reports.
 * Data is stored in the same database as Transport, so reports read it directly.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, Input, Loader, PageHeader, Select, StatCard, Table } from '../../components/ui-kit';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
import { dateTime, kg, money, wmsService } from './services/wmsService';
import './WmsPage.css';

const TABS = [
  { key: 'entry', label: 'Entry' },
  { key: 'txns', label: 'Transactions' },
  { key: 'stock', label: 'Stock' },
  { key: 'reports', label: 'Reports' },
];
const STATUS_TONE = { Finished: 'info', Confirmed: 'success', Cancelled: 'neutral', Draft: 'warning' };
const blankLine = () => ({ itemCode: '', kg: '', moistureKg: '' });

/* ------------------------------------------------------------------ Entry */
function EntryTab({ meta, onSaved }) {
  const scoped = meta.scopedGodownId;
  const [form, setForm] = useState({ type: 'GP', godownId: scoped || meta.godowns[0]?.id || '', vehicleNo: '', partnerId: '', soNo: '', ewayNo: '', w1Kg: '', w2Kg: '', remarks: '' });
  const [lines, setLines] = useState([blankLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);

  const typeInfo = meta.types.find((t) => t.code === form.type);
  const isSale = typeInfo?.mode === 'sale';
  const partnerOptions = meta.partners
    .filter((p) => p.type === (isSale ? 'Customer' : 'Vendor') && (!p.godownId || p.godownId === Number(form.godownId)))
    .map((p) => ({ value: String(p.id), label: p.name }));
  const itemOptions = meta.items.filter((i) => (typeInfo?.direction === 'in' ? i.kind === 'loose' : true)).map((i) => ({ value: i.code, label: `${i.code} - ${i.name}` }));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value, ...(k === 'type' ? { partnerId: '' } : {}) }));
  const setLine = (i, k) => (e) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: e.target.value } : l)));

  const total = lines.reduce((s, l) => s + (Number(l.kg) || 0), 0);
  const net = form.w1Kg !== '' && form.w2Kg !== '' ? Math.abs(Number(form.w1Kg) - Number(form.w2Kg)) : null;
  const diff = net == null ? null : Math.round((net - total) * 100) / 100;

  async function submit(e) {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(null);
    try {
      const txn = await wmsService.createTxn({ ...form, partnerId: form.partnerId || null, lines: lines.filter((l) => l.itemCode || l.kg) });
      setSaved(txn);
      setLines([blankLine()]);
      setForm((f) => ({ ...f, vehicleNo: '', partnerId: '', soNo: '', ewayNo: '', w1Kg: '', w2Kg: '', remarks: '' }));
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save the entry."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="wms-form">
      {error && <Alert tone="danger">{error}</Alert>}
      {saved && <Alert tone="success" title={`Saved ${saved.billNo}`}>{kg(saved.totalKg)} kg, {money(saved.amount)}{saved.flagged ? ` - weight difference of ${kg(saved.diffKg)} kg, needs Head Office review.` : ''}</Alert>}
      <Card title="Weighbridge entry" icon={ClipboardCheck}>
        <div className="wms-grid">
          <Select label="Type" value={form.type} onChange={set('type')} options={meta.types.map((t) => ({ value: t.code, label: t.label }))} />
          <Select label="Godown" value={String(form.godownId)} onChange={set('godownId')} disabled={Boolean(scoped)} options={meta.godowns.map((g) => ({ value: String(g.id), label: g.name }))} />
          <Input label="Vehicle number" value={form.vehicleNo} onChange={set('vehicleNo')} placeholder="TN10AB1234" required />
          <Select label={isSale ? 'Customer' : 'Vendor'} value={form.partnerId} onChange={set('partnerId')} placeholder="Select" options={partnerOptions} />
          {isSale && <Input label="Sales order no." value={form.soNo} onChange={set('soNo')} />}
          {isSale && <Input label="E-way bill no." value={form.ewayNo} onChange={set('ewayNo')} />}
          <Input label="First weighment (kg)" type="number" min="0" step="0.01" value={form.w1Kg} onChange={set('w1Kg')} />
          <Input label="Second weighment (kg)" type="number" min="0" step="0.01" value={form.w2Kg} onChange={set('w2Kg')} />
        </div>
      </Card>
      <Card title="Items" action={<Button type="button" size="sm" variant="secondary" icon={Plus} onClick={() => setLines((l) => [...l, blankLine()])}>Add line</Button>}>
        {lines.map((l, i) => (
          <div className="wms-line" key={i}>
            <Select aria-label="Item" value={l.itemCode} onChange={setLine(i, 'itemCode')} placeholder="Item" options={itemOptions} />
            <Input aria-label="Weight (kg)" type="number" min="0" step="0.01" placeholder="Weight kg" value={l.kg} onChange={setLine(i, 'kg')} />
            {!isSale && <Input aria-label="Moisture (kg)" type="number" min="0" step="0.01" placeholder="Moisture kg" value={l.moistureKg} onChange={setLine(i, 'moistureKg')} />}
            <Button type="button" variant="ghost" icon={Trash2} aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} />
          </div>
        ))}
        <p className="wms-recon">
          Lines total <strong>{kg(total)} kg</strong>
          {net != null && <> | Weighbridge net <strong>{kg(net)} kg</strong> | <Badge tone={Math.abs(diff) > 0 ? 'warning' : 'success'}>{diff === 0 ? 'Matches' : `Difference ${kg(diff)} kg`}</Badge></>}
        </p>
      </Card>
      <div><Button type="submit" loading={saving}>Save entry</Button></div>
    </form>
  );
}

/* ------------------------------------------------------------------ Transactions */
function TxnTab({ meta, refreshKey, canConfirm, canCancel }) {
  const [filters, setFilters] = useState({ type: '', status: '', q: '', flagged: '' });
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const load = useCallback(() => {
    setError('');
    wmsService.listTxns(Object.fromEntries(Object.entries(filters).filter(([, v]) => v))).then(setRows).catch((e) => setError(getErrorMessage(e)));
  }, [filters]);
  useEffect(load, [load, refreshKey]);

  async function act(fn, id) {
    setBusy(id); setError('');
    try { await fn(id); load(); } catch (e) { setError(getErrorMessage(e)); } finally { setBusy(null); }
  }
  const columns = [
    { key: 'billNo', header: 'Bill no.' },
    { key: 'createdAt', header: 'Date', render: (r) => dateTime(r.createdAt) },
    { key: 'godown', header: 'Godown' },
    { key: 'vehicleNo', header: 'Vehicle' },
    { key: 'party', header: 'Party', render: (r) => r.party || '-' },
    { key: 'totalKg', header: 'Kg', align: 'right', render: (r) => kg(r.totalKg) },
    { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
    { key: 'status', header: 'Status', render: (r) => <><Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>{r.flagged && <Badge tone="warning">Diff {kg(r.diffKg)}</Badge>}</> },
    { key: 'actions', header: '', render: (r) => (
      <span className="wms-actions">
        {canConfirm && r.status === 'Finished' && <Button size="sm" variant="secondary" loading={busy === r.id} onClick={() => act(wmsService.confirmTxn, r.id)}>Confirm</Button>}
        {canCancel && r.status !== 'Cancelled' && <Button size="sm" variant="ghost" loading={busy === r.id} onClick={() => window.confirm(`Cancel ${r.billNo}?`) && act(wmsService.cancelTxn, r.id)}>Cancel</Button>}
      </span>) },
  ];
  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div className="wms-form">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="wms-filters">
        <Input aria-label="Search" placeholder="Search bill, vehicle, party" value={filters.q} onChange={setF('q')} />
        <Select aria-label="Type" value={filters.type} onChange={setF('type')} options={[{ value: '', label: 'All types' }, ...meta.types.map((t) => ({ value: t.code, label: t.code }))]} />
        <Select aria-label="Status" value={filters.status} onChange={setF('status')} options={[{ value: '', label: 'All statuses' }, ...['Finished', 'Confirmed', 'Cancelled'].map((s) => ({ value: s, label: s }))]} />
        <Select aria-label="Weight check" value={filters.flagged} onChange={setF('flagged')} options={[{ value: '', label: 'All weights' }, { value: '1', label: 'Weight difference only' }]} />
      </div>
      {rows ? <Table columns={columns} data={rows} emptyMessage="No transactions yet." /> : <Loader label="Loading transactions" />}
    </div>
  );
}

/* ------------------------------------------------------------------ Stock */
function StockTab({ refreshKey }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { wmsService.stock().then(setRows).catch((e) => setError(getErrorMessage(e))); }, [refreshKey]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!rows) return <Loader label="Loading stock" />;
  return (
    <>
      <Alert tone="info">Stock is calculated from this system's own entries, so it always matches the transactions.</Alert>
      <Table
        columns={[
          { key: 'godown', header: 'Godown' },
          { key: 'code', header: 'Item', render: (r) => `${r.code} - ${r.name}` },
          { key: 'kind', header: 'Kind' },
          { key: 'kg', header: 'Stock (kg)', align: 'right', render: (r) => kg(r.kg) },
        ]}
        data={rows.map((r) => ({ ...r, id: `${r.godownId}-${r.code}` }))}
        emptyMessage="No stock yet."
      />
    </>
  );
}

/* ------------------------------------------------------------------ Reports */
function ReportsTab({ refreshKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { wmsService.summary().then(setData).catch((e) => setError(getErrorMessage(e))); }, [refreshKey]);
  const totals = useMemo(() => {
    const t = { in: 0, out: 0, inAmt: 0, outAmt: 0 };
    (data?.byGodown || []).forEach((r) => {
      const dir = ['GP', 'VP', 'IP'].includes(r.type) ? 'in' : 'out';
      t[dir] += r.kg; t[`${dir}Amt`] += r.amount;
    });
    return t;
  }, [data]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <Loader label="Loading reports" />;
  return (
    <div className="wms-form">
      <div className="wms-stats">
        <StatCard label="Inward (kg)" value={kg(totals.in)} tone="success" />
        <StatCard label="Outward (kg)" value={kg(totals.out)} tone="primary" />
        <StatCard label="Purchase value" value={money(totals.inAmt)} tone="warning" />
        <StatCard label="Sales value" value={money(totals.outAmt)} tone="success" />
      </div>
      <Card title="By godown and type">
        <Table columns={[{ key: 'godown', header: 'Godown' }, { key: 'type', header: 'Type' }, { key: 'txns', header: 'Txns', align: 'right' }, { key: 'kg', header: 'Kg', align: 'right', render: (r) => kg(r.kg) }, { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) }]}
          data={data.byGodown.map((r) => ({ ...r, id: `${r.godown}-${r.type}` }))} emptyMessage="No data yet." />
      </Card>
      <Card title="Day-wise movement">
        <Table columns={[{ key: 'day', header: 'Day', render: (r) => new Date(r.day).toLocaleDateString('en-IN') }, { key: 'direction', header: 'Direction', render: (r) => (r.direction === 'in' ? 'Inward' : 'Outward') }, { key: 'kg', header: 'Kg', align: 'right', render: (r) => kg(r.kg) }]}
          data={data.byDay.map((r) => ({ ...r, id: `${r.day}-${r.direction}` }))} emptyMessage="No data yet." />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ Page */
export default function WmsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('entry');
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => { wmsService.meta().then(setMeta).catch((e) => setError(getErrorMessage(e, "Couldn't load WMS data."))); }, []);

  const canConfirm = ['admin', 'head', 'supervisor'].includes(user?.role);
  const canCancel = ['admin', 'head'].includes(user?.role);
  return (
    <div className="wms-page">
      <PageHeader title="WMS" subtitle="Weighbridge entries, stock and reports for every godown" />
      <nav className="wms-tabs" aria-label="WMS sections">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={`wms-tab${tab === t.key ? ' is-active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </nav>
      {error && <Alert tone="danger">{error}</Alert>}
      {!meta && !error && <Loader label="Loading WMS" />}
      {meta && tab === 'entry' && <EntryTab meta={meta} onSaved={() => setRefreshKey((k) => k + 1)} />}
      {meta && tab === 'txns' && <TxnTab meta={meta} refreshKey={refreshKey} canConfirm={canConfirm} canCancel={canCancel} />}
      {meta && tab === 'stock' && <StockTab refreshKey={refreshKey} />}
      {meta && tab === 'reports' && <ReportsTab refreshKey={refreshKey} />}
    </div>
  );
}
