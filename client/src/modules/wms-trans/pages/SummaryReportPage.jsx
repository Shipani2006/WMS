/** WMS Trans > Reports > Summary: bills grouped by date and bill type, with totals (like the old Weighment Summary). */
import { Fragment, useRef, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Loader, PageHeader } from '../../../components/ui-kit';
import ReportFilters from '../components/ReportFilters';
import TableReportActions from '../../../components/report-actions/TableReportActions';
import { groupBy, kg, sum, useBillReport } from '../components/useBillReport';
import { blobErrorMessage, downloadFile } from '../services/mastersToolsService';

const th = { textAlign: 'left', padding: 'var(--space-2)', whiteSpace: 'nowrap' };
const td = { padding: 'var(--space-1) var(--space-2)' };
const num = { ...td, textAlign: 'right' };

export default function SummaryReportPage() {
  const { items, truncated, loading, error, search } = useBillReport();
  const [shown, setShown] = useState(null); // the filters of the bills on screen: the Excel file has the same ones
  const [busy, setBusy] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const box = useRef(null);

  async function download() {
    setBusy(true); setDownloadError('');
    try {
      await downloadFile('/wms-trans/reports/summary/download', shown);
    } catch (e) {
      setDownloadError(await blobErrorMessage(e, "Couldn't download the report."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Summary" subtitle="Weighment summary: bills by date and type, with totals" />
      <Card>
        <ReportFilters onSearch={(params) => { setShown(params); setDownloadError(''); search(params); }} loading={loading} />
        {downloadError && <Alert tone="danger">{downloadError}</Alert>}
        {items && items.length > 0 && <div style={{ marginBottom: 'var(--space-3)' }}><Button variant="secondary" onClick={download} loading={busy}>Download Excel</Button></div>}
        {error && <Alert tone="danger">{error}</Alert>}
        {truncated && <Alert tone="warning">Too many bills to show. Narrow the dates or location.</Alert>}
        {loading && !items && <Loader />}
        {!items && !loading && !error && (
          <EmptyState icon={SearchIcon} title="No report yet"
            description="Choose your dates and any other filters above, then run the report." />
        )}
        {items && items.length === 0 && (
          <EmptyState title="No bills found" description="No bills match these filters. Try a wider date range or another location." />
        )}
        {items && items.length > 0 && (
          <div style={{ overflowX: 'auto' }} ref={box}>
            <TableReportActions box={box} title="Weighment Summary" dates={shown} excel={false} />
            <table className="grid-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>S.No</th><th style={th}>Bill No</th><th style={th}>Vehicle No</th><th style={th}>Vendor/Customer Name</th><th style={{ ...th, textAlign: 'right' }}>Load</th><th style={{ ...th, textAlign: 'right' }}>Empty</th><th style={{ ...th, textAlign: 'right' }}>Net Weight</th><th style={th}>Status</th></tr></thead>
              <tbody>
                {groupBy(items, (r) => r.billDate).map(([date, dayRows]) => (
                  <Fragment key={date}>
                    <tr><td colSpan={8} style={{ ...td, fontWeight: 600, background: 'var(--color-surface-muted, #f3f4f6)' }}>Weigh Date: {date}</td></tr>
                    {groupBy(dayRows, (r) => r.pType).map(([type, rows]) => (
                      <Fragment key={`${date}-${type}`}>
                        <tr><td colSpan={8} style={{ ...td, fontStyle: 'italic' }}>{type}</td></tr>
                        {rows.map((r, i) => (
                          <tr key={r.id} style={{ borderTop: '1px solid var(--color-border, #e5e7eb)' }}>
                            <td style={td}>{i + 1}</td><td style={td}>{r.billNo}</td><td style={td}>{r.vehicleNo}</td><td style={td}>{r.partyName}</td>
                            <td style={num}>{kg(r.loadWeight)}</td><td style={num}>{kg(r.emptyWeight)}</td><td style={num}>{kg(r.netWeight)}</td><td style={td}>{r.status}</td>
                          </tr>
                        ))}
                        <tr key={`${date}-${type}-t`} style={{ fontWeight: 600 }}><td colSpan={6} style={{ ...td, textAlign: 'right' }}>{type} total ({rows.length})</td><td style={num}>{kg(sum(rows, 'netWeight'))}</td><td /></tr>
                      </Fragment>
                    ))}
                    <tr key={`${date}-t`} style={{ fontWeight: 600 }}><td colSpan={6} style={{ ...td, textAlign: 'right' }}>Date total ({dayRows.length})</td><td style={num}>{kg(sum(dayRows, 'netWeight'))}</td><td /></tr>
                  </Fragment>
                ))}
                <tr style={{ fontWeight: 700, borderTop: '2px solid var(--color-border, #9ca3af)' }}><td colSpan={6} style={{ ...td, textAlign: 'right' }}>Grand Total ({items.length} bills)</td><td style={num}>{kg(sum(items, 'netWeight'))}</td><td /></tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
