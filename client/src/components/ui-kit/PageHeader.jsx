import { groupOfPath } from '../../config/pageGroups';
import './PageHeader.css';

/**
 * Page title block: the group it sits under, the title, and one line saying
 * what the page is for. Actions sit on the right.
 *
 *   <PageHeader title="Van Master" subtitle="..." actions={<Button>Add</Button>} />
 *
 * The small group label is worked out from the URL, so every page shows where
 * it sits without each one having to repeat it. Pass `eyebrow` to set it by
 * hand, or `eyebrow={false}` on a page that should not show one.
 */
export function PageHeader({ title, subtitle, actions, eyebrow, className = '' }) {
  const path = typeof window === 'undefined' ? '' : window.location.pathname;
  const group = eyebrow === undefined ? groupOfPath(path) : eyebrow;

  return (
    <header className={['page-header', className].filter(Boolean).join(' ')}>
      <div className="page-header__text">
        {group ? <p className="page-header__eyebrow">{group}</p> : null}
        <h1 className="page-header__title">{title}</h1>
        {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}

export default PageHeader;

