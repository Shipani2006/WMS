/** Edit and Delete buttons for one User Master row. */
import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Alert, Button, Input, Modal, Select } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { userMasterService } from '../services/userMasterService';

export const STATUS_OPTIONS = [{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }];

export function EditUser({ row, locations, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const openModal = () => { setForm({ locationId: String(row.locationId), status: row.status, password: '' }); setErrors({}); setError(''); setOpen(true); };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await userMasterService.update(row.id, form);
      setOpen(false);
      onDone();
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't save the user."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Pencil} onClick={openModal}>Edit</Button>
      {open && (
        <Modal title={`Edit ${row.userName}`} onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <Select label="Location" value={form.locationId} onChange={set('locationId')} error={errors.locationId}
              options={locations.map((l) => ({ value: String(l.id), label: l.name }))} />
            <Select label="Status" value={form.status} onChange={set('status')} error={errors.status} options={STATUS_OPTIONS} />
            <Input label="New password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')}
              error={errors.password} hint="Leave empty to keep the current password" />
          </div>
        </Modal>
      )}
    </>
  );
}

export function DeleteUser({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await userMasterService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the user."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} disabled={row.isProtected} title={row.isProtected ? 'Admin accounts cannot be deleted' : undefined}
        onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Delete user" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Delete user <strong>{row.userName}</strong> ({row.locationName})? This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
