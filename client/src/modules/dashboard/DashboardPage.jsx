/** Dashboard - empty page. Build this module here. */
import { EmptyState, PageHeader } from '../../components/ui-kit';

export default function DashboardPage() {
  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Overview of WMS and WMS Trans will appear here." />
      <EmptyState title="Nothing here yet" description="This page is intentionally empty." />
    </div>
  );
}
