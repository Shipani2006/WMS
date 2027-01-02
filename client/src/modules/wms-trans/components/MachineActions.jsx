/** Edit and Delete buttons for one machine row (WMS Configuration). */
import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Alert, Button, Input, Modal } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { configurationService } from '../services/configurationService';

export function EditMachine({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const openModal = () => { setForm({ pcName: row.pcName, weighmentSystem: row.weighmentSystem, location: row.location }); setErrors({}); setError(''); setOpen(true); };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await configurationService.update(row.id, form);
      setOpen(false);
      onDone();
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't save the machine."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Pencil} onClick={openModal}>Edit</Button>
      {open && (
        <Modal title={`Edit ${row.machineId}`} onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <Input label="PC name" value={form.pcName} onChange={set('pcName')} error={errors.pcName} />
            <Input label="Weighment system" value={form.weighmentSystem} onChange={set('weighmentSystem')} error={errors.weighmentSystem} />
            <Input label="Location" value={form.location} onChange={set('location')} error={errors.location} />
          </div>
        </Modal>
      )}
    </>
  );
}

export function DeleteMachine({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await configurationService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the machine."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Delete machine" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Delete machine <strong>{row.machineId}</strong> ({row.pcName}, {row.location})? This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
