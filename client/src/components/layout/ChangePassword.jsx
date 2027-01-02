/** Dialog to change your own password. The server ends every session afterwards, so this signs out. */
import { useState } from 'react';
import { getErrorMessage } from '../../services/api';
import { authService } from '../../services/authService';
import { Alert, Button, Input, Modal } from '../ui-kit';

const EMPTY = { currentPassword: '', newPassword: '', repeat: '' };

export default function ChangePassword({ onClose, onChanged }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (k, label, autoComplete) => (
    <Input id={`cp-${k}`} label={label} type="password" autoComplete={autoComplete} value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />
  );

  async function submit(e) {
    e.preventDefault();
    if (form.newPassword !== form.repeat) return setError('The two new passwords are not the same.');
    setError(''); setBusy(true);
    try {
      await authService.changePassword(form.currentPassword, form.newPassword);
      onChanged();
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't change the password."));
      setBusy(false);
    }
  }

  return (
    <Modal title="Change password" size="sm" onClose={busy ? undefined : onClose}>
      <form onSubmit={submit} style={{ display: 'grid', gap: 'var(--space-4)' }}>
        {error && <Alert tone="danger">{error}</Alert>}
        {field('currentPassword', 'Current password', 'current-password')}
        {field('newPassword', 'New password (8 or more, with a letter and a digit)', 'new-password')}
        {field('repeat', 'New password again', 'new-password')}
        <Button type="submit" loading={busy}>Change password</Button>
      </form>
    </Modal>
  );
}
