import { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, PageHeader } from '../../../components/ui-kit';
import { wmsService } from '../../wms/wmsService';
import { getErrorMessage } from '../../../services/api';
import '../../wms/wms.css';

/**
 * WMS Trans > Van > Van Master: add, rename and retire the vans the other Van screens pick from.
 * Until this screen existed the list was four rows put there by a migration, with no way to change them.
 */
export default function VanMaster() {
  const [vans, setVans] = useState([]);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const fail = (text) => setMsg({ type: 'error', text });
  const load = useCallback(
    () => wmsService.vans(true).then(setVans).catch(() => fail('Could not load the van list.')),
    []
  );
  useEffect(() => { load(); }, [load]);

  const clear = () => { setVehicleNumber(''); setEditing(null); setMsg(null); };

  const save = async () => {
    setMsg(null);
    if (!vehicleNumber.trim()) return fail('Vehicle number is required.');
    setBusy(true);
    try {
      if (editing) {
        await wmsService.updateVan(editing.id, { vehicleNumber, isActive: editing.isActive });
        setMsg({ type: 'ok', text: 'Van updated.' });
      } else {
        await wmsService.addVan({ vehicleNumber });
        setMsg({ type: 'ok', text: 'Van added.' });
      }
      clear();
      load();
    } catch (e) {
      fail(e.response?.data?.data?.errors?.vehicleNumber || getErrorMessage(e, 'Could not save the van.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (v) => {
    setMsg(null);
    try {
      await wmsService.updateVan(v.id, { vehicleNumber: v.vehicleNumber, isActive: !v.isActive });
      load();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not change the van.'));
    }
  };

  const remove = async (v) => {
    setMsg(null);
    if (!window.confirm(`Remove van ${v.vehicleNumber}?\n\nIf it has purchase orders it is retired instead, so the old orders still read correctly.`)) return;
    try {
      const r = await wmsService.deleteVan(v.id);
      setMsg({ type: 'ok', text: r.retired ? `${v.vehicleNumber} has orders, so it was retired, not deleted.` : `${v.vehicleNumber} deleted.` });
      if (editing?.id === v.id) clear();
      load();
    } catch (e) {
      fail(getErrorMessage(e, 'Could not remove the van.'));
    }
  };

  return (
    <div className="wbc">
      <PageHeader title="Van Master" subtitle="The vans a purchase order and a van sheet can be raised for" />
      {msg && <div className={`wbc__msg wbc__msg--${msg.type}`} role="status">{msg.text}</div>}

      <fieldset className="wbc__panel">
        <legend>{editing ? `Edit ${editing.vehicleNumber}` : 'Add a van'}</legend>
        <div className="wbc__row">
          <label htmlFor="vm-no">Vehicle Number</label>
          <input
            id="vm-no"
            value={vehicleNumber}
            onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
            maxLength={40}
            placeholder="TN00VA0001"
          />
        </div>
        <div className="wbc__btns wbc__btns--left">
          {/* Clear only empties the box, so it stays quiet; Add creates a van, and
              wears the green this app gives every create. Red is kept for Remove
              in the table below, which Add used to be indistinguishable from. */}
          <button type="button" className="wbc__btn wbc__btn--ghost" onClick={clear}>Clear</button>
          <button type="button" className="wbc__btn wbc__btn--green" disabled={busy} onClick={save}>
            {busy ? 'Saving…' : editing ? 'Update' : 'Add'}
          </button>
        </div>
      </fieldset>

      <div className="wbc__tablewrap">
        <table className="wbc__table">
          <thead>
            <tr><th>Vehicle Number</th><th>Status</th><th>Edit</th><th>Remove</th></tr>
          </thead>
          <tbody>
            {vans.map((v) => (
              <tr key={v.id} className={v.isActive ? undefined : 'is-muted'}>
                <td>{v.vehicleNumber}</td>
                <td>
                  <Button size="sm" variant="ghost" onClick={() => toggleActive(v)}>
                    {v.isActive ? 'Active' : 'Retired'}
                  </Button>
                </td>
                <td>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={Pencil}
                    onClick={() => { setEditing(v); setVehicleNumber(v.vehicleNumber); setMsg(null); }}
                  >
                    Edit
                  </Button>
                </td>
                <td>
                  <Button size="sm" variant="danger" icon={Trash2} onClick={() => remove(v)}>Remove</Button>
                </td>
              </tr>
            ))}
            {vans.length === 0 && <tr><td colSpan={4}>No vans yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
