/** WMS Trans > Reports > Activity Log Report: what each user did on each bill. */
import FilterReport from '../components/FilterReport';

const w = (n) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const columns = [
  { key: 'billNo', header: 'Bill Number' },
  { key: 'locationName', header: 'Location Name' },
  { key: 'transactionType', header: 'Transaction Type' },
  { key: 'materialType', header: 'Material Type' },
  { key: 'materialName', header: 'Material Name' },
  { key: 'materialWeight', header: 'Material Weight', align: 'right', render: (r) => w(r.materialWeight), sortValue: (r) => r.materialWeight },
  { key: 'userName', header: 'User Name' },
  { key: 'loggedAt', header: 'Date & Time', sortValue: (r) => r.sortAt },
];

export default function ActivityLogReportPage() {
  return <FilterReport title="Activity Report (Transactions)" subtitle="Which user weighed which material on each bill, and when" endpoint="/wms-trans/reports/activity-log" columns={columns}
    filters={[{ key: 'from', label: 'From date', type: 'date' }, { key: 'to', label: 'To Date', type: 'date' }, { key: 'locationId', label: 'Location', type: 'location' }, { key: 'billNo', label: 'Bill No', type: 'text' }]} />;
}
