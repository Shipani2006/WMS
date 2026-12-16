/** WMS Trans > Reports > Summary: bills grouped by date and bill type, with totals (like the old Weighment Summary). */
import { Fragment } from 'react';
import { Alert, Card, Loader, PageHeader } from '../../../components/ui-kit';
import ReportFilters from '../components/ReportFilters';
import { groupBy, kg, sum, useBillReport } from '../components/useBillReport';

const th = { textAlign: 'left', padding: 'var(--space-2)', whiteSpace: 'nowrap' };
const td = { padding: 'var(--space-1) var(--space-2)' };
const num = { ...td, textAlign: 'right' };

export default function SummaryReportPage() {
  const { items, truncated, loading, error, search } = useBillReport();
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Summary" subtitle="Weighment summary: bills by date and type, with totals" />
      <Card>
        <ReportFilters onSearch={search} loading={loading} />
        {error && <Alert tone="danger">{error}</Alert>}
        {truncated && <Alert tone="warning">Too many bills to show. Narrow the dates or location.</Alert>}
        {loading && !items && <Loader />}
        {items && items.length === 0 && <p style={{ color: 'var(--color-text-muted)' }}>No bills found.</p>}
        {items && items.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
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
