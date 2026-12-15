/** Edit and Delete buttons for one Group Master row. */
import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Alert, Button, Input, Modal } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { groupMasterService } from '../services/groupMasterService';

export function EditGroup({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await groupMasterService.update(row.id, { name });
      setOpen(false);
      onDone();
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't save the group."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setName(row.name); setErrors({}); setError(''); setOpen(true); }}>Edit</Button>
      {open && (
        <Modal title="Edit group" size="sm" onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && !errors.name && <Alert tone="danger">{error}</Alert>}
          <Input label="Group name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        </Modal>
      )}
    </>
  );
}

export function DeleteGroup({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await groupMasterService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the group."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Delete group" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Delete group <strong>{row.name}</strong>? This cannot be undone.</p>
        </Modal>
      )}
    </>
  );
}
