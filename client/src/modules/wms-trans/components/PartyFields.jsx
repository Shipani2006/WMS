/** The Business Partner fields, used by the Insert form on the page and by the Edit window. */
import { Input, Select } from '../../../components/ui-kit';

export const EMPTY_PARTY = {
  partyName: '', partyType: '', contactNo: '', locationId: '', address: '', gstin: '', panNo: '',
  customerName: '', accountNo: '', ifscCode: '', bankName: '', branch: '', status: 'Active',
};

/** A row from the API -> form values. */
export const partyToForm = (r) => ({
  ...EMPTY_PARTY, ...Object.fromEntries(Object.keys(EMPTY_PARTY).map((k) => [k, r[k] ?? ''])), locationId: r.locationId ? String(r.locationId) : '',
});

// the old form's own spellings of the locations (its table and other screens use the full names)
const FORM_NAMES = {
  'Cheemasandra-bangalore': 'Cheemasandra', Madhavaram: 'Manjambakkam', Puducherry: 'Pondicherry', 'Harlur-bangalore': 'Harlur',
  'Dasanapura-bangalore': 'Dasanapura', 'Wagholi- pune': 'Wagholi', 'Bhosari- pune': 'Bhosari',
};

const grid = { display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' };

export default function PartyFields({ form, setForm, errors, locations, partyTypes }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const text = (k, label, extra = {}) => <Input label={label} value={form[k]} onChange={set(k)} error={errors[k]} autoComplete="off" {...extra} />;
  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
      <div style={grid}>
        {text('partyName', 'Party Name *')}
        <Select label="Party Type *" value={form.partyType} onChange={set('partyType')} error={errors.partyType} placeholder="Select"
          options={partyTypes.map((t) => ({ value: t, label: t }))} />
        {text('contactNo', 'Contact No')}
        <Select label="Location" value={form.locationId} onChange={set('locationId')} error={errors.locationId}
          options={[{ value: '', label: 'Select' }, ...locations.map((l) => ({ value: String(l.id), label: FORM_NAMES[l.name] || l.name }))]} />
        {text('address', 'Address')}
        {text('gstin', 'GSTIN')}
        {text('panNo', 'Pan No')}
        <Select label="Status" value={form.status} onChange={set('status')} error={errors.status}
          options={[{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]} />
      </div>
      <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)' }}>Account Details</h3>
      <div style={grid}>
        {text('customerName', 'Customer Name')}
        {text('accountNo', 'Account Number')}
        {text('ifscCode', 'IFSC Code')}
        {text('bankName', 'Bank Name')}
        {text('branch', 'Branch')}
      </div>
    </div>
  );
}
