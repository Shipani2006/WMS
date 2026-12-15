/** WMS Trans > Reports > Stock Report: stock of each material by location. */
import FilterReport from '../components/FilterReport';
import { useRemoteOptions } from '../components/useRemoteOptions';

const q = (n) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const columns = [
  { key: 'materialName', header: 'Material Name' },
  { key: 'quantity', header: 'Quantity', align: 'right', render: (r) => q(r.quantity), sortValue: (r) => r.quantity },
  { key: 'location', header: 'Location' },
];

export default function StockReportPage() {
  const materials = useRemoteOptions('/wms-trans/reports/stock/materials', (d) => d.items);
  return <FilterReport title="Stock Summary" subtitle="Stock of each material by location" endpoint="/wms-trans/reports/stock" columns={columns}
    filters={[{ key: 'locationId', label: 'Location', type: 'location' }, { key: 'material', label: 'Material Name', type: 'select', options: materials }]} />;
}
