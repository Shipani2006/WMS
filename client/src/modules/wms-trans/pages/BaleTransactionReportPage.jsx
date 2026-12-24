/** WMS Trans > Reports > Bale Transaction Report: every scanned bale with its weight, material and invoice. */
import FilterReport from '../components/FilterReport';
import { useRemoteOptions } from '../components/useRemoteOptions';

const w = (n) => Number(n).toLocaleString('en-IN');
const dmy = (s) => (s ? s.split('/').reverse().join('') : '');
const columns = [
  { key: 'scannedDate', header: 'Scanned Date', sortValue: (r) => dmy(r.scannedDate) },
  { key: 'location', header: 'Location' },
  { key: 'supervisor', header: 'Supervisor Name' },
  { key: 'baleNo', header: 'Bale No', sortValue: (r) => Number(r.baleNo) || 0 },
  { key: 'qrDate', header: 'Qr Date', sortValue: (r) => String(r.qrDate || '').replace(/^(\d\d)-(\d\d)-(\d{4})/, '$3$2$1') },
  { key: 'weight', header: 'Weight', align: 'right', render: (r) => w(r.weight), sortValue: (r) => r.weight },
  { key: 'materialName', header: 'Material Name' },
  { key: 'status', header: 'Status' },
  { key: 'partyName', header: 'Party Name' },
  { key: 'invoiceNo', header: 'Invoice No' },
  { key: 'invoiceDate', header: 'Invoice Date', sortValue: (r) => dmy(r.invoiceDate) },
];

export default function BaleTransactionReportPage() {
  const materials = useRemoteOptions('/wms-trans/reports/bales/filters', (d) => d.materials);
  const supervisors = useRemoteOptions('/wms-trans/reports/bales/filters', (d) => d.supervisors);
  return <FilterReport title="Bale Transcation Report" endpoint="/wms-trans/reports/bales" columns={columns}
    filters={[{ key: 'from', label: 'From Date', type: 'date' }, { key: 'to', label: 'To Date', type: 'date' }, { key: 'locationId', label: 'Branch Filter', type: 'location' },
      { key: 'material', label: 'Material Name', type: 'select', options: materials }, { key: 'supervisor', label: 'Supervisor Name', type: 'select', options: supervisors }]} />;
}
