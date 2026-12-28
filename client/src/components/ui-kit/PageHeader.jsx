import {
  BarChart3, Boxes, ClipboardList, Cog, Database, Printer, Truck,
} from 'lucide-react';
import { groupOfPath } from '../../config/pageGroups';
import './PageHeader.css';

/* Each sidebar group gets its own mark and tint, so a screen is recognisable
   before the title is read, and two tabs of the same name (Weighment Slip sits
   under both Print groups) never look alike. */
const MARKS = {
  Setting: [Cog, 'slate'],
  Masters: [Database, 'violet'],
  Reports: [BarChart3, 'blue'],
  'Print - Purchase': [Printer, 'green'],
  'Print - Sales': [Printer, 'amber'],
  'Load Sheet': [ClipboardList, 'teal'],
  Van: [Truck, 'rose'],
  'Stock Available For Sale': [Boxes, 'indigo'],
};

/**
 * Page title block: the group it sits under, the title, and one line saying
 * what the page is for. Actions sit on the right.
 *
 *   <PageHeader title="Van Master" subtitle="..." actions={<Button>Add</Button>} />
 *
 * The group is worked out from the URL, so every page shows where it sits
 * without each one having to repeat it. Pass `eyebrow` to set it by hand, or
 * `eyebrow={false}` on a page that should not show one.
 */
export function PageHeader({ title, subtitle, actions, eyebrow, className = '' }) {
  const path = typeof window === 'undefined' ? '' : window.location.pathname;
  const group = eyebrow === undefined ? groupOfPath(path) : eyebrow;
  const [Mark, tone] = MARKS[group] || [];
  // "Print - Purchase" reads as a trail, the way the sidebar nests it
  const trail = group ? String(group).split(' - ') : [];

  return (
    <header
      className={['page-header', tone && `page-header--${tone}`, className].filter(Boolean).join(' ')}
    >
      <div className="page-header__main">
        {Mark && (
          <span className="page-header__mark" aria-hidden="true">
            <Mark size={20} strokeWidth={2} />
          </span>
        )}
        <div className="page-header__text">
          {trail.length > 0 && (
            <p className="page-header__eyebrow">
              {trail.map((part, i) => (
                <span key={part}>
                  {i > 0 && <i className="page-header__sep" aria-hidden="true">/</i>}
                  {part}
                </span>
              ))}
            </p>
          )}
          <h1 className="page-header__title">{title}</h1>
          {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}

export default PageHeader;
