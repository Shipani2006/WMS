/** WMS Trans > Reports > Bale Conversion Report: loose material turned into bales, one row per conversion bill. */
import FilterReport from '../components/FilterReport';

const w = (n) => Number(n).toLocaleString('en-IN');
const columns = [
  { key: 'billNo', header: 'Bill No' },
  { key: 'billDate', header: 'Bill Date', sortValue: (r) => r.billDate.split('/').reverse().join('') },
  { key: 'location', header: 'Location' },
  { key: 'fromMaterial', header: 'From Material Name' },
  { key: 'toMaterial', header: 'To Material Name' },
  { key: 'baleCount', header: 'Bale Count', align: 'right' },
  { key: 'weight', header: 'Weight', align: 'right', render: (r) => w(r.weight), sortValue: (r) => r.weight },
  { key: 'status', header: 'Status' },
];

export default function BaleConversionReportPage() {
  return <FilterReport title="Bale Conversion Report" endpoint="/wms-trans/reports/bale-conversions" columns={columns}
    filters={[{ key: 'from', label: 'From date', type: 'date' }, { key: 'to', label: 'To Date', type: 'date' }, { key: 'locationId', label: 'Location', type: 'location' }, { key: 'billNo', label: 'Bill No', type: 'text' }]} />;
}
