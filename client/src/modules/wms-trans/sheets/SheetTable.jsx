import { useMemo, useState } from 'react';

/** The text a cell is searched by: a stored date also matches the way it is shown (24/12/2026). */
const searchText = (v) => {
  const s = String(v ?? '');
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return (d ? `${s} ${d[3]}/${d[2]}/${d[1]} ${d[3]}-${d[2]}-${d[1]}` : s).toLowerCase();
};

/**
 * Table with "Show entries", Search and paging, like the list screens of the old system.
 * columns: [{ key, label, render?(row), align?, total? }]   (total: true adds a Total row)
 */
export default function SheetTable({ columns, rows, rowKey = 'id', empty = 'No data available.', onRowClick }) {
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((r) => columns.some((c) => searchText(r[c.key]).includes(s)));
  }, [rows, q, columns]);

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const cur = Math.min(page, pages - 1);
  const slice = filtered.slice(cur * size, cur * size + size);
  const hasTotals = columns.some((c) => c.total);
  const sum = (key) => filtered.reduce((s, r) => s + Number(r[key] || 0), 0);
  const fmt = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  return (
    <div className="wsx__table">
      <div className="wsx__tools">
        <label>Show{' '}
          <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }} aria-label="Show entries">
            {[10, 25, 50, 100].map((n) => <option key={n}>{n}</option>)}
          </select>{' '}entries
        </label>
        <label>Search:{' '}<input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Search table" /></label>
      </div>
      <div className="wbc__tablewrap wsx__wrap">
        <table className="wbc__table">
          <thead><tr>{columns.map((c) => <th key={c.key} style={c.align ? { textAlign: c.align } : undefined}>{c.label}</th>)}</tr></thead>
          <tbody>
            {slice.map((r, i) => (
              <tr key={r[rowKey] ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {columns.map((c) => <td key={c.key} style={c.align ? { textAlign: c.align } : undefined}>{c.render ? c.render(r) : r[c.key]}</td>)}
              </tr>
            ))}
            {slice.length === 0 && <tr><td colSpan={columns.length} className="wbc__empty">{empty}</td></tr>}
          </tbody>
          {hasTotals && slice.length > 0 && (
            <tfoot>
              <tr>{columns.map((c, i) => <th key={c.key} style={c.align ? { textAlign: c.align } : undefined}>{c.total ? fmt(sum(c.key)) : i === 0 ? 'Total' : ''}</th>)}</tr>
            </tfoot>
          )}
        </table>
      </div>
      <div className="wsx__pager">
        <span>{filtered.length === 0 ? 'No entries' : `Showing ${cur * size + 1} to ${Math.min(filtered.length, cur * size + size)} of ${filtered.length} entries`}</span>
        <span>
          <button type="button" className="wbc__btn wbc__btn--sm wbc__btn--navy" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>{' '}
          <button type="button" className="wbc__btn wbc__btn--sm wbc__btn--navy" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
        </span>
      </div>
    </div>
  );
}
