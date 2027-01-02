/** WMS Trans > Reports > Vehicle Transaction: like the old page, only filters and a Download button (an Excel file, one sheet per date). */
import { useState } from 'react';
import { Alert, Card, PageHeader } from '../../../components/ui-kit';
import ReportFilters from '../components/ReportFilters';
import { blobErrorMessage, downloadFile } from '../services/mastersToolsService';

export default function VehicleTransactionPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download(params) {
    setBusy(true); setError('');
    try {
      await downloadFile('/wms-trans/reports/vehicle-transaction/download', params);
    } catch (e) {
      setError(await blobErrorMessage(e, "Couldn't download the report."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Vehicle Transcation Report" />
      <Card>
        {error && <Alert tone="danger">{error}</Alert>}
        <ReportFilters onSearch={download} loading={busy} vehicleFirst downloadOnly />
      </Card>
    </div>
  );
}
