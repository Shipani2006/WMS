/** WMS Trans > Masters > Bale User Mapping: the bale users of each location. */
import { useEffect, useState } from 'react';
import { Card, PageHeader } from '../../../components/ui-kit';
import DataTable from '../../../components/data-table/DataTable';
import { useAuth } from '../../../context/AuthContext';
import { BaleUserButton, DeleteBaleUser } from '../components/BaleUserActions';
import { BALE_USERS_ENDPOINT, baleUserService } from '../services/baleUserService';

const CAN_CHANGE = ['admin', 'head'];

export default function BaleUserMappingPage() {
  const { user } = useAuth();
  const canChange = CAN_CHANGE.includes(user?.role);
  const [locations, setLocations] = useState([]);
  const [version, setVersion] = useState(0); // changing it makes the table load again

  useEffect(() => { baleUserService.locations().then(setLocations).catch(() => setLocations([])); }, []);

  const columns = [
    { key: 'userNo', header: 'User ID' },
    { key: 'userName', header: 'User Name' },
    { key: 'locationName', header: 'User Location' },
    ...(canChange ? [
      { key: 'edit', header: 'Edit', sortable: false, render: (row, { reload }) => <BaleUserButton row={row} locations={locations} onDone={reload} /> },
      { key: 'delete', header: 'Action', sortable: false, render: (row, { reload }) => <DeleteBaleUser row={row} onDone={reload} /> },
    ] : []),
  ];

  return (
    <div style={{ display: 'grid', gap: 'var(--space-4)', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeader title="Bale UserMaster" subtitle="Bale users of each location"
        actions={canChange ? <BaleUserButton locations={locations} onDone={() => setVersion((v) => v + 1)} /> : null} />
      <Card>
        <DataTable endpoint={BALE_USERS_ENDPOINT} dataKey="items" columns={columns} params={{ v: version }} />
      </Card>
    </div>
  );
}
