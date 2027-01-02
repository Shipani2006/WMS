/** F3 key only, as in the desktop app (nothing is shown): record the Eway bill number and dispatch time of a finished, unconfirmed bill. */
import { wmsService } from './wmsService';
import { getErrorMessage } from '../../services/api';

export default function DispatchButton({ bill, ewayBillNo, onSaved, onError }) {
  if (!bill || bill.status === 'confirmed') return null;
  const save = async () => {
    if (!ewayBillNo.trim()) return onError('Enter the Eway bill number first.');
    try {
      onSaved(await wmsService.dispatch(bill.id, { ewayBillNo }));
    } catch (e) {
      onError(getErrorMessage(e, 'Could not save the Eway bill number.'));
    }
  };
  return <button type="button" hidden data-key="F3" onClick={save} />;
}
