/** WMS Trans > Reports > Vehicle Transaction: trips of each vehicle in the chosen dates, with its bills. */
import { Fragment, useState } from 'react';
import { Alert, Card, Loader, PageHeader } from '../../../components/ui-kit';
import ReportFilters from '../components/ReportFilters';
import { groupBy, kg, sum, useBillReport } from '../components/useBillReport';

const th = { textAlign: 'left', padding: 'var(--space-2)', whiteSpace: 'nowrap' };
const td = { padding: 'var(--space-1) var(--space-2)' };

export default function VehicleTransactionPage() {
  const { items, truncated, loading, error, search } = useBillReport();
  const [open, setOpen] = useState(null);
  const vehicles = items ? groupBy(items.filter((r) => r.vehicleNo), (r) => r.vehicleNo.replace(/\s+/g, '').toUpperCase()).sort((a, b) => b[1].length - a[1].length) : [];
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Vehicle Transaction" subtitle="Trips of every vehicle in the chosen dates. Click a vehicle to see its bills" />
      <Card>
        <ReportFilters onSearch={(p) => { setOpen(null); search(p); }} loading={loading} vehicleFirst />
        {error && <Alert tone="danger">{error}</Alert>}
        {truncated && <Alert tone="warning">Too many bills to show. Narrow the dates or location.</Alert>}
        {loading && !items && <Loader />}
        {items && vehicles.length === 0 && <p style={{ color: 'var(--color-text-muted)' }}>No vehicle transactions found.</p>}
        {vehicles.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Vehicle No</th><th style={{ ...th, textAlign: 'right' }}>Trips</th><th style={{ ...th, textAlign: 'right' }}>Net Weight</th></tr></thead>
              <tbody>
                {vehicles.map(([key, rows]) => (
                  <Fragment key={key}>
                    <tr style={{ borderTop: '1px solid var(--color-border, #e5e7eb)' }}>
                      <td style={td}><button type="button" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key} style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>{rows[0].vehicleNo}</button></td>
                      <td style={{ ...td, textAlign: 'right' }}>{rows.length}</td><td style={{ ...td, textAlign: 'right' }}>{kg(sum(rows, 'netWeight'))}</td>
                    </tr>
                    {open === key && (
                      <tr key={`${key}-d`}><td colSpan={3} style={{ ...td, background: 'var(--color-surface-muted, #f9fafb)' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead><tr><th style={th}>Date</th><th style={th}>Bill No</th><th style={th}>Type</th><th style={th}>Vendor/Customer Name</th><th style={{ ...th, textAlign: 'right' }}>Net</th></tr></thead>
                          <tbody>{rows.map((r) => <tr key={r.id}><td style={td}>{r.billDate}</td><td style={td}>{r.billNo}</td><td style={td}>{r.pType}</td><td style={td}>{r.partyName}</td><td style={{ ...td, textAlign: 'right' }}>{kg(r.netWeight)}</td></tr>)}</tbody>
                        </table>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
