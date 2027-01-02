/** Add / Edit (one modal) and Delete for Bale User Mapping. */
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Input, Modal, Select } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { baleUserService } from '../services/baleUserService';

/** Pass `row` to edit that bale user; leave it out to add a new one. */
export function BaleUserButton({ row, locations, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ userName: '', locationId: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const openModal = () => {
    setForm(row ? { userName: row.userName, locationId: String(row.locationId) } : { userName: '', locationId: '' });
    setErrors({}); setError(''); setOpen(true);
  };

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      if (row) await baleUserService.update(row.id, form); else await baleUserService.create(form);
      setOpen(false);
      onDone();
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't save the bale user."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {row
        ? <Button size="sm" variant="secondary" icon={Pencil} onClick={openModal}>Edit</Button>
        : <Button icon={Plus} onClick={openModal}>Add Bale User</Button>}
      {open && (
        <Modal title={row ? `Edit ${row.userName}` : 'Add Bale User'} size="sm" onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{row ? 'Save' : 'Add'}</Button></>}>
          {error && !Object.keys(errors).length && <Alert tone="danger">{error}</Alert>}
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <Input label="User Name" value={form.userName} onChange={set('userName')} error={errors.userName} autoComplete="off" />
            <Select label="User Location" value={form.locationId} onChange={set('locationId')} error={errors.locationId} placeholder="Select"
              options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
          </div>
          {!row && <p style={{ marginTop: 'var(--space-3)', fontSize: 'var(--font-size-sm)', color: 'var(--color-text-muted)' }}>The User ID is given automatically (the next number at that location).</p>}
        </Modal>
      )}
    </>
  );
}

export function DeleteBaleUser({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await baleUserService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the bale user."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Delete bale user" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Delete bale user <strong>{row.userName}</strong> ({row.locationName})? This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
