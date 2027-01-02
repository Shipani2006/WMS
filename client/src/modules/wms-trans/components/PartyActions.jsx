/** Edit and Delete buttons for one Business Partner row. */
import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Alert, Button, Modal } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { businessPartnerService } from '../services/businessPartnerService';
import PartyFields, { partyToForm } from './PartyFields';

export function EditParty({ row, locations, partyTypes, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await businessPartnerService.update(row.id, form);
      setOpen(false);
      onDone();
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't save the business partner."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setForm(partyToForm(row)); setErrors({}); setError(''); setOpen(true); }}>Edit</Button>
      {open && (
        <Modal title={`Edit ${row.partyName}`} size="lg" onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && !Object.keys(errors).length && <Alert tone="danger">{error}</Alert>}
          <PartyFields form={form} setForm={setForm} errors={errors} locations={locations} partyTypes={partyTypes} />
        </Modal>
      )}
    </>
  );
}

export function DeleteParty({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await businessPartnerService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the business partner."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Delete business partner" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Delete <strong>{row.partyName}</strong>? This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
