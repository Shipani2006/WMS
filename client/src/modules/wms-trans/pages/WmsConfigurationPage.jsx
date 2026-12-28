/** WMS Trans > Setting > WMS Configuration: the weighbridge machines. */
import { Card, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { useAuth } from '../../../context/AuthContext';
import { DeleteMachine, EditMachine } from '../components/MachineActions';
import { CONFIGURATION_ENDPOINT } from '../services/configurationService';

/** 2024-05-09 -> 09/05/2024 */
const formatDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const CAN_EDIT = ['admin', 'head'];

export default function WmsConfigurationPage() {
  const { user } = useAuth();
  const canEdit = CAN_EDIT.includes(user?.role);

  const columns = [
    { key: 'date', header: 'Date', text: (r) => formatDate(r.date), sortValue: (r) => r.date },
    { key: 'machineId', header: 'Machine ID' },
    { key: 'pcName', header: 'PC Name' },
    { key: 'weighmentSystem', header: 'Weightment System' },
    { key: 'location', header: 'Location' },
    ...(canEdit ? [
      { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <EditMachine row={row} onDone={reload} /> },
      { key: 'delete', header: 'Delete', sortable: false, render: (row, { reload }) => <DeleteMachine row={row} onDone={reload} /> },
    ] : []),
  ];

  return (
    <div>
      <PageHeader title="Configuration" subtitle="Weighbridge machines and where they are installed" />
      <Card>
        <DataTable endpoint={CONFIGURATION_ENDPOINT} dataKey="items" columns={columns} />
      </Card>
    </div>
  );
}
