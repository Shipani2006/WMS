/** WMS - empty page. Build this module here. */
import { EmptyState, PageHeader } from '../../components/ui-kit';

export default function WmsPage() {
  return (
    <div>
      <PageHeader title="WMS" subtitle="WMS pages will be built here." />
      <EmptyState title="Nothing here yet" description="This page is intentionally empty." />
    </div>
  );
}
