/**
 * WMS Trans > Masters > Material Rate Update.
 * 1) Choose location, business partner type, name and transaction type, press Get Material, edit the rates, Save.
 * 2) "Rate Updated To": choose another location / partner / type and copy the rates shown above onto it.
 */
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, PageHeader, Select } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import PartyPicker from '../components/PartyPicker';
import { mastersToolsService } from '../services/mastersToolsService';

const PARTNER_TYPES = ['Individual Items', 'Customer', 'Vendor'];
const TRANSACTION_TYPES = ['Purchase', 'Sales'];
const EMPTY = { locationId: '', partnerType: '', party: null, transactionType: '' };
const grid = { display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' };

/** The four choices that pick one set of rates. */
function Scope({ value, onChange, locations, errors = {}, idPrefix }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value, ...(k === 'partnerType' || k === 'locationId' ? { party: null } : {}) });
  const needsParty = value.partnerType === 'Customer' || value.partnerType === 'Vendor';
  return (
    <div style={grid}>
      <Select id={`${idPrefix}-loc`} label="Location" value={value.locationId} onChange={set('locationId')} error={errors.locationId} placeholder="--Select--"
        options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
      <Select id={`${idPrefix}-type`} label="Business Partner Type" value={value.partnerType} onChange={set('partnerType')} error={errors.partnerType} placeholder="Select"
        options={PARTNER_TYPES.map((t) => ({ value: t, label: t }))} />
      {needsParty && <PartyPicker type={value.partnerType} locationId={value.locationId} value={value.party} onChange={(party) => onChange({ ...value, party })} error={errors.partyId} />}
      <Select id={`${idPrefix}-txn`} label="Transcation Type" value={value.transactionType} onChange={set('transactionType')} error={errors.transactionType} placeholder="Select"
        options={TRANSACTION_TYPES.map((t) => ({ value: t, label: t }))} />
    </div>
  );
}

const toQuery = (s) => ({ locationId: s.locationId, partnerType: s.partnerType, partyId: s.party?.id, transactionType: s.transactionType });

export default function MaterialRateUpdatePage() {
  const [locations, setLocations] = useState([]);
  const [source, setSource] = useState(EMPTY);
  const [target, setTarget] = useState(EMPTY);
  const [loaded, setLoaded] = useState(null); // the scope the rows below belong to
  const [rows, setRows] = useState([]);       // [{ itemId, name, rate, original }]
  const [search, setSearch] = useState('');
  const [errors, setErrors] = useState({});
  const [targetErrors, setTargetErrors] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => { mastersToolsService.locations().then(setLocations).catch((e) => setError(getErrorMessage(e, "Couldn't load the locations."))); }, []);

  const reset = () => { setError(''); setMessage(''); setErrors({}); setTargetErrors({}); };

  async function getMaterial(e) {
    e?.preventDefault();
    if (dirty.length && !window.confirm(`${dirty.length} rate change(s) are not saved. Load again and lose them?`)) return;
    reset(); setBusy('get');
    try {
      const items = await mastersToolsService.rates(toQuery(source));
      setRows(items.map((i) => ({ ...i, rate: i.rate === null ? '' : String(i.rate), original: i.rate === null ? '' : String(i.rate) })));
      setLoaded(source); setSearch('');
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't load the materials."));
      setRows([]); setLoaded(null);
    } finally {
      setBusy('');
    }
  }

  const dirty = rows.filter((r) => r.bad || r.rate.trim() !== r.original.trim());
  const invalid = rows.some((r) => r.bad); // the box shows text the browser cannot read as a number
  // the choices above were changed after Get Material: what is listed belongs to the old ones
  const stale = Boolean(loaded) && JSON.stringify(source) !== JSON.stringify(loaded);

  async function save() {
    reset(); setBusy('save');
    try {
      const out = await mastersToolsService.saveRates({ ...toQuery(loaded), rates: dirty.map((r) => ({ itemId: r.itemId, rate: r.rate.trim() === '' ? null : r.rate })) });
      setRows((rs) => rs.map((r) => ({ ...r, original: r.rate })));
      setMessage(`${out.changed} rate(s) saved.`);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save the rates."));
    } finally {
      setBusy('');
    }
  }

  async function copy() {
    reset(); setBusy('copy');
    try {
      const out = await mastersToolsService.copyRates({ from: toQuery(loaded), to: toQuery(target) });
      setMessage(`${out.copied} rate(s) copied.`);
    } catch (err) {
      setTargetErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't copy the rates."));
    } finally {
      setBusy('');
    }
  }

  const q = search.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;

  return (
    <div style={{ display: 'grid', gap: 'var(--space-6)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div>
        <PageHeader title="Material Rate Update" subtitle="Rate of each item for a location, partner and transaction type" />
        <Card>
          <form onSubmit={getMaterial} noValidate style={{ display: 'grid', gap: 'var(--space-4)' }}>
            {error && !Object.keys(errors).length && !Object.keys(targetErrors).length && <Alert tone="danger">{error}</Alert>}
            {message && <Alert tone="success">{message}</Alert>}
            <Scope value={source} onChange={setSource} locations={locations} errors={errors} idPrefix="src" />
            <div><Button type="submit" loading={busy === 'get'}>Get Material</Button></div>
          </form>

          {loaded && (
            <div style={{ marginTop: 'var(--space-6)', display: 'grid', gap: 'var(--space-3)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <div style={{ flex: '1 1 220px', maxWidth: 300 }}><Input label="Search material" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" /></div>
                <Button onClick={save} loading={busy === 'save'} disabled={!dirty.length || invalid || stale}>{dirty.length ? `Save ${dirty.length} change(s)` : 'Save'}</Button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="grid-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr><th style={{ textAlign: 'left', padding: 'var(--space-2)' }}>Material Name</th><th style={{ textAlign: 'left', padding: 'var(--space-2)', width: 160 }}>Rate</th></tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.itemId} style={{ borderTop: '1px solid var(--color-border, #e5e7eb)' }}>
                        <td style={{ padding: 'var(--space-2)' }}>{r.name}</td>
                        <td style={{ padding: 'var(--space-1) var(--space-2)' }}>
                          <input type="number" min="0" step="0.01" inputMode="decimal" disabled={busy === 'save'} aria-label={`Rate of ${r.name}`} value={r.rate}
                            onChange={(e) => setRows((rs) => rs.map((x) => (x.itemId === r.itemId ? { ...x, rate: e.target.value, bad: e.target.validity.badInput } : x)))}
                            style={{ width: '100%', padding: 'var(--space-2)', font: 'inherit', borderRadius: 'var(--radius-md)', border: `1px solid ${r.rate.trim() !== r.original.trim() ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #d1d5db)'}` }} />
                        </td>
                      </tr>
                    ))}
                    {shown.length === 0 && <tr><td colSpan={2} style={{ padding: 'var(--space-3)', color: 'var(--color-text-muted)' }}>No matching material.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>
      </div>

      <div>
        <PageHeader title="Rate Updated To" subtitle="Copy the rates above onto another location / partner / transaction type" />
        <Card>
          <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
            <Scope value={target} onChange={setTarget} locations={locations} errors={targetErrors} idPrefix="dst" />
            <div>
              <Button onClick={copy} loading={busy === 'copy'} disabled={!loaded || stale || dirty.length > 0}>Update</Button>
              {stale && <p style={{ marginTop: 'var(--space-2)', color: 'var(--color-text-muted)' }}>The choices above changed. Press Get Material again.</p>}
              {!loaded && <p style={{ marginTop: 'var(--space-2)', color: 'var(--color-text-muted)' }}>Press Get Material above first.</p>}
              {loaded && dirty.length > 0 && <p style={{ marginTop: 'var(--space-2)', color: 'var(--color-text-muted)' }}>Save your changes above first.</p>}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
