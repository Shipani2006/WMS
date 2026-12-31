/**
 * WMS Trans > Masters > Material Rate Update, worked like the old screen:
 * 1) Choose location, business partner type, name and transaction type, press Get Material: the materials
 *    and their rates are downloaded as an Excel file. Edit the Rate column in it.
 * 2) "Rate Updated To": choose where the rates go, choose the file and press Upload.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Input, PageHeader, Select } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import PartyPicker from '../components/PartyPicker';
import { blobErrorMessage, downloadFile, mastersToolsService } from '../services/mastersToolsService';

const PARTNER_TYPES = [{ value: 'Individual Items', label: 'Individuals Items' }, { value: 'Customer', label: 'Customer' }, { value: 'Vendor', label: 'Vendor' }];
const TRANSACTION_TYPES = ['Purchase', 'Sales'];
const EMPTY = { locationId: '', partnerType: '', party: null, transactionType: '' };
const grid = { display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' };

/** The four choices that pick one set of rates. */
function Scope({ value, onChange, locations, typeLabel, errors = {} }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value, ...(k === 'partnerType' || k === 'locationId' ? { party: null } : {}) });
  const needsParty = value.partnerType === 'Customer' || value.partnerType === 'Vendor';
  return (
    <div style={grid}>
      <Select label="Location" value={value.locationId} onChange={set('locationId')} error={errors.locationId} placeholder="--Select--"
        options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
      <Select label={typeLabel} value={value.partnerType} onChange={set('partnerType')} error={errors.partnerType} placeholder="Select" options={PARTNER_TYPES} />
      <PartyPicker type={needsParty ? value.partnerType : ''} disabled={!needsParty} locationId={value.locationId} value={value.party}
        onChange={(party) => onChange({ ...value, party })} error={errors.partyId} />
      <Select label="Transcation Type" value={value.transactionType} onChange={set('transactionType')} error={errors.transactionType} placeholder="Select"
        options={TRANSACTION_TYPES.map((t) => ({ value: t, label: t }))} />
    </div>
  );
}

const toQuery = (s) => ({ locationId: s.locationId, partnerType: s.partnerType, partyId: s.party?.id, transactionType: s.transactionType });
/** What is still to be chosen, in the same words the server uses. */
function missing(s) {
  const e = {};
  if (!s.locationId) e.locationId = 'Choose a location';
  if (!s.partnerType) e.partnerType = 'Choose a business partner type';
  else if (s.partnerType !== 'Individual Items' && !s.party) e.partyId = `Choose a ${s.partnerType.toLowerCase()}`;
  if (!s.transactionType) e.transactionType = 'Choose a transaction type';
  return e;
}

export default function MaterialRateUpdatePage() {
  const [locations, setLocations] = useState([]);
  const [source, setSource] = useState(EMPTY);
  const [target, setTarget] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [targetErrors, setTargetErrors] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const picker = useRef(null);

  useEffect(() => { mastersToolsService.locations().then(setLocations).catch((e) => setError(getErrorMessage(e, "Couldn't load the locations."))); }, []);

  const reset = () => { setError(''); setMessage(''); setErrors({}); setTargetErrors({}); };

  async function getMaterial(e) {
    e.preventDefault();
    reset();
    const need = missing(source);
    if (Object.keys(need).length) { setErrors(need); return; }
    setBusy('get');
    try {
      await downloadFile('/wms-trans/material-rates/file', toQuery(source));
    } catch (err) {
      setError(await blobErrorMessage(err, "Couldn't download the materials."));
    } finally {
      setBusy('');
    }
  }

  async function upload(e) {
    e.preventDefault();
    reset();
    const need = missing(target);
    if (!file) need.file = 'Choose the file to upload';
    if (Object.keys(need).length) { setTargetErrors(need); return; }
    setBusy('upload');
    try {
      const out = await mastersToolsService.uploadRates(toQuery(target), file);
      setMessage(`${out.changed} rate(s) updated.`);
      setFile(null); if (picker.current) picker.current.value = '';
    } catch (err) {
      const found = err.response?.data?.data?.errors || {};
      setTargetErrors(found);
      setError(found.rates || getErrorMessage(err, "Couldn't upload the rates."));
    } finally {
      setBusy('');
    }
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-6)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div>
        <PageHeader title="Material Rate Update" subtitle="Get the materials as a file, edit the rates, upload it" />
        {error && <Alert tone="danger">{error}</Alert>}
        {message && <Alert tone="success">{message}</Alert>}
        <Card>
          <form onSubmit={getMaterial} noValidate style={{ display: 'grid', gap: 'var(--space-4)' }}>
            <Scope value={source} onChange={setSource} locations={locations} typeLabel="Business Partner Type" errors={errors} />
            <div><Button type="submit" loading={busy === 'get'}>Get Material</Button></div>
          </form>
        </Card>
      </div>
      <Card>
        <form onSubmit={upload} noValidate style={{ display: 'grid', gap: 'var(--space-4)' }}>
          <Scope value={target} onChange={setTarget} locations={locations} typeLabel="Rate Updated To" errors={targetErrors} />
          <div style={{ maxWidth: 420 }}>
            <Input ref={picker} label="File" type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} error={targetErrors.file} />
          </div>
          <div><Button type="submit" loading={busy === 'upload'}>Upload</Button></div>
        </form>
      </Card>
    </div>
  );
}
