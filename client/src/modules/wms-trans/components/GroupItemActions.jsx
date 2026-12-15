/** Edit and Delete buttons for one Group Item Mapping row. */
import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Alert, Button, Modal, Select } from '../../../components/ui-kit';
import { getErrorMessage } from '../../../services/api';
import { groupItemService } from '../services/groupItemService';

export const toOptions = (list) => list.map((x) => ({ value: String(x.id), label: x.name }));

export function EditMapping({ row, groups, items, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    setSaving(true); setError(''); setErrors({});
    try {
      await groupItemService.update(row.id, form);
      setOpen(false);
      onDone();
    } catch (err) {
      setErrors(err.response?.data?.data?.errors || {});
      setError(getErrorMessage(err, "Couldn't save the mapping."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setForm({ groupId: String(row.groupId), itemId: String(row.itemId) }); setErrors({}); setError(''); setOpen(true); }}>Edit</Button>
      {open && (
        <Modal title="Edit mapping" size="sm" onClose={saving ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}>
          {error && !Object.keys(errors).length && <Alert tone="danger">{error}</Alert>}
          <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <Select label="Group Name" value={form.groupId} onChange={set('groupId')} error={errors.groupId} options={toOptions(groups)} />
            <Select label="Item Name" value={form.itemId} onChange={set('itemId')} error={errors.itemId} options={toOptions(items)} />
          </div>
        </Modal>
      )}
    </>
  );
}

export function DeleteMapping({ row, onDone }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      await groupItemService.remove(row.id);
      setOpen(false);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't delete the mapping."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => { setError(''); setOpen(true); }}>Delete</Button>
      {open && (
        <Modal title="Delete mapping" size="sm" onClose={busy ? undefined : () => setOpen(false)}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button variant="danger" onClick={remove} loading={busy}>Delete</Button></>}>
          {error && <Alert tone="danger">{error}</Alert>}
          <p>Remove <strong>{row.materialName}</strong> from <strong>{row.groupName}</strong>?</p>
        </Modal>
      )}
    </>
  );
}
