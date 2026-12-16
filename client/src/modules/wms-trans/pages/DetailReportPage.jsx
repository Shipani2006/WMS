/** WMS Trans > Reports > Detail: one row per bill (location, type, vehicle, party, weights), searchable and sortable. */
import { useState } from 'react';
import { Card, PageHeader } from '../../../components/ui-kit';
import ReportFilters from '../components/ReportFilters';
import { kg } from '../components/useBillReport';
import DataTable from '../../../components/data-table/DataTable';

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
];
export default function DetailReportPage() {
  const [params, setParams] = useState(null);
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Detail" subtitle="Every bill of the chosen dates, one row each" />
      <Card>
        <ReportFilters onSearch={setParams} />
        {params && <DataTable endpoint="/wms-trans/reports/bills" dataKey="items" columns={columns} params={params} defaultPageSize={25} emptyMessage="No bills found." />}
      </Card>
    </div>
  );
}
