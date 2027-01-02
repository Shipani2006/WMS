/** WMS Trans > Setting > API Keys: let another application read bills and stock. Administrators only. */
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, PageHeader, Select } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { getErrorMessage } from '../../../services/api';
import { API_KEYS_ENDPOINT, apiKeyService } from '../services/apiKeyService';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const EMPTY = { name: '', locationId: '', expiresInDays: '365' };

export default function ApiKeysPage() {
  const [locations, setLocations] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [created, setCreated] = useState(null); // { name, key }: shown once
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => { apiKeyService.locations().then(setLocations).catch(() => setLocations([])); }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function create(e) {
    e.preventDefault();
    setBusy(true); setError(''); setCreated(null); setCopied(false);
    try {
      setCreated(await apiKeyService.create(form));
      setForm(EMPTY);
      setVersion((v) => v + 1);
    } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  }

  async function copy() {
    // clipboard access is refused on a plain http:// address; the key stays selectable
    try { await navigator.clipboard.writeText(created.key); setCopied(true); } catch { setError('Select the key and copy it.'); }
  }

  async function revoke(row, reload) {
    if (!window.confirm(`Revoke the key of "${row.name}"? That application stops working at once.`)) return;
    setError('');
    try { await apiKeyService.revoke(row.id); reload(); } catch (err) { setError(getErrorMessage(err)); }
  }

  const columns = [
    { key: 'name', header: 'Application' },
    { key: 'keyPrefix', header: 'Key starts with' },
    { key: 'location', header: 'Location' },
    { key: 'createdAt', header: 'Created', text: (r) => when(r.createdAt), sortValue: (r) => r.createdAt },
    { key: 'expiresAt', header: 'Expires', text: (r) => (r.expiresAt ? when(r.expiresAt) : 'Never'), sortValue: (r) => r.expiresAt || '' },
    { key: 'lastUsedAt', header: 'Last used', text: (r) => when(r.lastUsedAt), sortValue: (r) => r.lastUsedAt || '' },
    { key: 'status', header: 'Status' },
    { key: 'revoke', header: 'Action', sortable: false, render: (row, { reload }) => (row.revokedAt ? '-' : <Button type="button" variant="danger" onClick={() => revoke(row, reload)}>Revoke</Button>) },
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="API Keys" subtitle="Let another application read bills and stock. A key cannot add or change anything." />
      {error && <Alert tone="danger">{error}</Alert>}
      {created && (
        <Alert tone="success">
          <b>Key for {created.name}.</b> Copy it now: it is not shown again.
          <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
            <code style={{ wordBreak: 'break-all', userSelect: 'all' }}>{created.key}</code>
            <Button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
          </div>
        </Alert>
      )}
      <Card>
        <form onSubmit={create} style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', alignItems: 'end' }}>
          <Input label="Application name" value={form.name} onChange={set('name')} maxLength={80} required />
          <Select label="Location" value={form.locationId} onChange={set('locationId')} options={[{ value: '', label: 'All locations' }, ...locations.map((l) => ({ value: l.id, label: l.name }))]} />
          <Select label="Expires after" value={form.expiresInDays} onChange={set('expiresInDays')} options={[{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }, { value: '0', label: 'Never' }]} />
          <Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create key'}</Button>
        </form>
      </Card>
      <Card>
        <DataTable endpoint={API_KEYS_ENDPOINT} dataKey="items" columns={columns} params={{ v: version }} />
      </Card>
    </div>
  );
}
