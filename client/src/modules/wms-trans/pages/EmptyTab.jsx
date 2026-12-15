/** Placeholder for a WMS Trans tab that is not built yet: emptyTab('Masters') gives a page component. */
import { EmptyState, PageHeader } from '../../../components/ui-kit';

export function emptyTab(title) {
  function EmptyTab() {
    return (
      <div>
        <PageHeader title={title} />
        <EmptyState title="Nothing here yet" description="This tab will be built next." />
      </div>
    );
  }
  EmptyTab.displayName = `EmptyTab(${title})`;
  return EmptyTab;
}
