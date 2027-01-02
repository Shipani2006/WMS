/** Confirmed bills that are not in Zoho Books yet: look at what would be sent, then post. */
import { useCallback, useEffect, useState } from 'react';
import { Alert, PageHeader } from '../../../components/ui-kit';
import { api, getErrorMessage } from '../../../services/api';
import '../../wms/wms.css';

const unwrap = (r) => r.data.data;
const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function ZohoPostingPage() {
  const [state, setState] = useState({ enabled: false, configured: false, rows: [] });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(0);

  const load = useCallback(() => api.get('/zoho/postings').then(unwrap).then(setState)
    .catch((e) => setMsg({ tone: 'danger', text: getErrorMessage(e, 'Could not load the bills.') })), []);
  useEffect(() => { load(); }, [load]);

  const post = async (row) => {
    setMsg(null);
    setBusy(row.id);
    try {
      const p = await api.get(`/zoho/postings/${row.id}`).then(unwrap);
      const lines = p.lines.map((l) => `${l.name}: ${fmt(l.quantity)} kg x ${fmt(l.rate)}`).join('\n');
      if (!window.confirm(`Create this ${p.kind} in Zoho Books?\n\n${p.billNo} - ${p.party}\n${lines}`)) return;
      const done = await api.post(`/zoho/postings/${row.id}`).then(unwrap);
      setMsg({ tone: 'success', text: `${done.billNo} is in Zoho Books.` });
    } catch (e) {
      setMsg({ tone: 'danger', text: getErrorMessage(e, 'Could not post that bill.') });
    } finally {
      setBusy(0);
      load();
    }
  };

  const off = !state.enabled || !state.configured;
  return (
    <div>
      <PageHeader title="Zoho Books Posting" subtitle="A purchase becomes a Bill and a sale an Invoice. Only totals are sent." />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {off && <Alert tone="info">Posting is switched off. It needs the Zoho Books keys and ZOHO_POSTING_ENABLED=true in server/.env.</Alert>}
      <div className="wbc__tablewrap">
        <table className="wbc__table">
          <thead><tr><th>Bill No</th><th>Type</th><th>Party</th><th>Net (kg)</th><th>Last try</th><th /></tr></thead>
          <tbody>
            {state.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.billNo}</td><td>{r.transactionType}</td><td>{r.partyName}</td><td className="wbc__num">{fmt(r.materialWeight)}</td><td>{r.message || ''}</td>
                <td><button type="button" className="wbc__btn wbc__btn--blue wbc__btn--sm" disabled={off || busy === r.id} onClick={() => post(r)}>{busy === r.id ? 'Posting…' : 'Post'}</button></td>
              </tr>
            ))}
            {state.rows.length === 0 && <tr><td colSpan={6} className="wbc__empty">No confirmed bills waiting.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
