/** WMS Trans > Reports > Detail: one row per bill; "Legs" opens the weighing legs behind it (Sno, party, load type, gross, tare, net). */
import { useEffect, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Loader, Modal, PageHeader } from '../../../components/ui-kit';
import ReportFilters from '../components/ReportFilters';
import { kg } from '../components/useBillReport';
import DataTable from '../../../components/data-table/DataTable';
import { api, getErrorMessage } from '../../../services/api';

const th = { textAlign: 'left', padding: 'var(--space-2)', whiteSpace: 'nowrap' };
const td = { padding: 'var(--space-1) var(--space-2)' };
const num = { ...td, textAlign: 'right' };

function LegsDialog({ billNo, onClose }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  useEffect(() => {
    let live = true;
    api.get('/wms-trans/reports/bills/legs', { params: { billNo } })
      .then((r) => live && setState({ loading: false, error: '', data: r.data?.data ?? r.data }))
      .catch((e) => live && setState({ loading: false, error: getErrorMessage(e, 'Could not load the weighing legs.'), data: null }));
    return () => { live = false; };
  }, [billNo]);
  const { loading, error, data } = state;
  return (
    <Modal title={`Weighment ${billNo}`} size="lg" onClose={onClose} footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      {loading && <Loader />}
      {error && <Alert tone="danger">{error}</Alert>}
      {data && (
        <>
          <p style={{ margin: 0 }}>
            {data.bill.location} · {data.bill.billDate} · {data.bill.pType} · Vehicle <strong>{data.bill.vehicleNo}</strong>
          </p>
          <p style={{ margin: 'var(--space-1) 0 var(--space-3)', color: 'var(--color-text-muted)' }}>
            Gross {kg(data.bill.loadWeight)} · Tare {kg(data.bill.emptyWeight)} · Net {kg(data.bill.netWeight)} kg
          </p>
          {!data.hasLegs ? (
            <Alert tone="info">Only the totals are kept for this bill (it came from the old system), so there are no separate weighing legs to show.</Alert>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="grid-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Sno</th><th style={th}>Supplier Name</th><th style={th}>Material</th><th style={th}>Load Type</th><th style={{ ...th, textAlign: 'right' }}>Gross Weight</th><th style={{ ...th, textAlign: 'right' }}>Tare Weight</th><th style={{ ...th, textAlign: 'right' }}>Net Weight</th></tr></thead>
                <tbody>
                  {data.legs.map((l) => (
                    <tr key={l.sno} style={{ borderTop: '1px solid var(--color-border, #e5e7eb)' }}>
                      <td style={td}>{l.sno}</td><td style={td}>{l.supplier}</td><td style={td}>{l.material}</td><td style={td}>{l.loadType}</td>
                      <td style={num}>{kg(l.gross)}</td><td style={num}>{kg(l.tare)}</td><td style={num}>{kg(l.net)}</td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 600, borderTop: '2px solid var(--color-border, #9ca3af)' }}><td colSpan={6} style={{ ...td, textAlign: 'right' }}>Total net weight</td><td style={num}>{kg(data.legs.reduce((a, l) => a + l.net, 0))}</td></tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

export default function DetailReportPage() {
  const [params, setParams] = useState(null);
  const [run, setRun] = useState(0);
  const [legsFor, setLegsFor] = useState('');
  const columns = [
    { key: 'billNo', header: 'Bill No' },
    { key: 'billDate', header: 'Date' },
    { key: 'location', header: 'Location' },
    { key: 'pType', header: 'Type' },
    { key: 'vehicleNo', header: 'Vehicle No' },
    { key: 'partyName', header: 'Vendor/Customer Name' },
    { key: 'loadWeight', header: 'Load', align: 'right', render: (r) => kg(r.loadWeight), sortValue: (r) => r.loadWeight },
    { key: 'emptyWeight', header: 'Empty', align: 'right', render: (r) => kg(r.emptyWeight), sortValue: (r) => r.emptyWeight },
    { key: 'netWeight', header: 'Net Weight', align: 'right', render: (r) => kg(r.netWeight), sortValue: (r) => r.netWeight },
    { key: 'status', header: 'Status' },
    { key: 'legs', header: 'Legs', sortable: false, render: (r) => <Button size="sm" variant="ghost" onClick={() => setLegsFor(r.billNo)} aria-label={`Weighing legs of ${r.billNo}`}>Legs</Button> },
  ];
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Detail" subtitle="Every bill of the chosen dates, one row each. Legs shows the weighings behind a bill." />
      <Card>
        <ReportFilters onSearch={(f) => { setRun((n) => n + 1); setParams(f); }} />
        {params && <DataTable key={run} endpoint="/wms-trans/reports/bills" dataKey="items" columns={columns} params={params} exportTitle="Weighment Detail Report" defaultPageSize={25} emptyMessage="No bills found." />}
        {!params && (
          <EmptyState icon={SearchIcon} title="No report yet"
            description="Choose your dates and any other filters above, then run the report." />
        )}
      </Card>
      {legsFor && <LegsDialog key={legsFor} billNo={legsFor} onClose={() => setLegsFor('')} />}
    </div>
  );
}
