/** WMS Trans > Masters > Business Partner: add a vendor / customer, and browse (paged by the server) the thousands of existing ones. */
import { useEffect, useState } from 'react';
import { Alert, Button, Card, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { getErrorMessage } from '../../../services/api';
import { DeleteParty, EditParty } from '../components/PartyActions';
import PartyFields, { EMPTY_PARTY } from '../components/PartyFields';
import { PARTIES_ENDPOINT, businessPartnerService } from '../services/businessPartnerService';

export default function BusinessPartnerPage() {
  const [locations, setLocations] = useState([]);
  const [partyTypes, setPartyTypes] = useState([]);
  const [form, setForm] = useState(EMPTY_PARTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0); // changing it makes the table load again

  useEffect(() => {
    Promise.all([businessPartnerService.locations(), businessPartnerService.partyTypes()])
      .then(([l, t]) => { setLocations(l); setPartyTypes(t); })
      .catch((e) => setError(getErrorMessage(e, "Couldn't load the locations.")));
  }, []);

  const clear = () => { setForm(EMPTY_PARTY); setErrors({}); setError(''); setSaved(''); };

  async function submit(e) {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(''); setErrors({});
    try {
      const p = await businessPartnerService.create(form);
      setForm(EMPTY_PARTY);
      setSaved(`${p.partyName} added.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't add the business partner."));
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    { key: 'partyName', header: 'Party Name' },
    { key: 'partyType', header: 'Party Type' },
    { key: 'locationName', header: 'Location' },
    { key: 'contactNo', header: 'Contact No' },
    { key: 'customerName', header: 'Customer Name' },
    { key: 'accountNo', header: 'Account No' },
    { key: 'status', header: 'Status' },
    { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <EditParty row={row} locations={locations} partyTypes={partyTypes} onDone={reload} /> },
    { key: 'delete', header: 'Delete', sortable: false, render: (row, { reload }) => <DeleteParty row={row} onDone={reload} /> },
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-6)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div>
        <PageHeader title="Business Partner" subtitle="Vendors and customers" />
        <Card>
          <form onSubmit={submit} noValidate style={{ display: 'grid', gap: 'var(--space-4)' }}>
            {error && !Object.keys(errors).length && <Alert tone="danger">{error}</Alert>}
            {saved && <Alert tone="success">{saved}</Alert>}
            <PartyFields form={form} setForm={setForm} errors={errors} locations={locations} partyTypes={partyTypes} />
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <Button type="submit" loading={saving}>Submit</Button>
              <Button type="button" variant="secondary" onClick={clear} disabled={saving}>Clear</Button>
            </div>
          </form>
        </Card>
      </div>
      <div>
        <PageHeader title="View Details" subtitle="Vendors" />
        <Card>
          <DataTable serverSide endpoint={PARTIES_ENDPOINT} dataKey="items" columns={columns} params={{ v: version, type: 'Vendor' }} />
        </Card>
      </div>
    </div>
  );
}
