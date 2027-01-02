/** WMS Trans > Masters > Refresh: tells the weighbridge machines that the masters changed. */
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Alert, Button, Card, PageHeader } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { mastersToolsService } from '../services/mastersToolsService';

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');

export default function RefreshPage() {
  const [last, setLast] = useState(undefined); // undefined = loading, null = never
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => { mastersToolsService.lastRefresh().then(setLast).catch((e) => { setLast(null); setError(getErrorMessage(e, "Couldn't load the last refresh.")); }); }, []);

  async function refresh() {
    setBusy(true); setError(''); setDone(false);
    try {
      setLast(await mastersToolsService.refresh());
      setDone(true);
    } catch (e) {
      setError(getErrorMessage(e, 'Refresh failed.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Refresh" subtitle="Press Refresh after changing the masters, so the weighbridge machines load them again" />
      <Card>
        {error && <Alert tone="danger">{error}</Alert>}
        {done && <Alert tone="success">Refresh success.</Alert>}
        <Button icon={RefreshCw} onClick={refresh} loading={busy}>Refresh</Button>
        <p style={{ marginTop: 'var(--space-3)', color: 'var(--color-text-muted)' }}>
          {last === undefined ? 'Loading...' : last ? `Last refreshed ${when(last.refreshedAt)} by ${last.refreshedBy}.` : 'Never refreshed yet.'}
        </p>
      </Card>
    </div>
  );
}
