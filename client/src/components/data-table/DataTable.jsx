/**
 * DataTable: a table that loads its own rows from an API endpoint, with search,
 * "show N entries", click-to-sort headers and page buttons.
 *
 * You tell it WHERE the data is and WHAT the columns are; it does the rest:
 *
 *   <DataTable
 *     endpoint="/wms-trans/configuration"      // GET; the rows are in response.data[dataKey]
 *     dataKey="items"
 *     columns={[
 *       { key: 'machineId', header: 'MachineId' },
 *       { key: 'date', header: 'Date', text: (row) => formatDate(row.date) },        // text = what is shown, searched and sorted
 *       { key: 'actions', header: 'Edit', sortable: false, render: (row, { reload }) => <Button .../> },
 *     ]}
 *   />
 *
 * Column fields: key, header, text(row) -> string, render(row, { reload }) -> node,
 *                sortValue(row), sortable (default true), align ('left' | 'right' | 'center').
 * Filtering, sorting and paging happen in the browser, which suits lists up to a few thousand rows.
 *
 * For bigger lists add `serverSide`: the server then does the searching, sorting and paging. It gets
 * ?page=1&pageSize=10&search=...&sort=<column key>&dir=asc|desc and answers { [dataKey]: [...one page], total }.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Alert, Loader } from '../ui-kit';
import { api, getErrorMessage } from '../../services/api';
import ReportActions from '../report-actions/ReportActions';
import { figure, headingOf } from '../report-actions/report';
import './DataTable.css';

const PAGE_SIZES = [10, 25, 50, 100];
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const cellText = (column, row) => {
  if (column.text) return String(column.text(row) ?? '');
  const v = row[column.key];
  return v === null || v === undefined ? '' : String(v);
};

/** Page numbers to show: the first, the last and a few around the current one. */
function pageButtons(page, pages) {
  const set = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4, 5].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3, pages - 4].forEach((n) => set.add(n));
  return [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
}

export default function DataTable({ endpoint, dataKey = 'items', columns, defaultPageSize = 10, emptyMessage = 'No records to show.', rowKey = 'id', params, serverSide = false, exportTitle, exportExcel = true }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: null, dir: 'asc' });
  const [total, setTotal] = useState(0); // serverSide: rows matching the search
  const [truncated, setTruncated] = useState(false); // the server had more rows than it sends at once
  const [query, setQuery] = useState(''); // serverSide: the search text, a moment after typing stops

  useEffect(() => {
    if (!serverSide) return undefined;
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search, serverSide]);

  const paramsKey = JSON.stringify(params || {});
  const latest = useRef(0); // a slow answer to an older search must not replace a newer one
  const reload = useCallback(() => {
    setError('');
    const mine = ++latest.current;
    const extra = serverSide ? { page, pageSize, search: query, sort: sort.key || undefined, dir: sort.dir } : {};
    return api
      .get(endpoint, { params: { ...JSON.parse(paramsKey), ...extra } })
      .then((res) => { if (mine !== latest.current) return; setRows(res.data.data[dataKey] || []); setTotal(res.data.data.total ?? 0); setTruncated(Boolean(res.data.data.truncated)); })
      .catch((err) => mine === latest.current && setError(getErrorMessage(err, "Couldn't load the data. Try again.")));
  }, [endpoint, dataKey, paramsKey, serverSide, page, pageSize, query, sort.key, sort.dir]);

  useEffect(() => {
    if (!serverSide) setRows(null);
    reload();
  }, [reload, serverSide]);

  const searchable = useMemo(() => columns.filter((c) => c.sortable !== false || c.text), [columns]);
  const filtered = useMemo(() => {
    if (!rows || serverSide) return [];
    const q = search.trim().toLowerCase();
    const list = q ? rows.filter((row) => searchable.some((c) => cellText(c, row).toLowerCase().includes(q))) : rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return list;
    const value = (row) => (col.sortValue ? col.sortValue(row) : cellText(col, row));
    const sorted = [...list].sort((a, b) => {
      const x = value(a); const y = value(b);
      return typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    });
    return sort.dir === 'desc' ? sorted.reverse() : sorted;
  }, [rows, search, sort, columns, searchable, serverSide]);

  const count = serverSide ? total : filtered.length;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  // the last row of the last page was deleted: ask for the page that exists now
  useEffect(() => { if (serverSide && rows && page > pages) setPage(pages); }, [serverSide, rows, page, pages]);
  const visible = !rows ? [] : serverSide ? rows : filtered.slice(start, start + pageSize);

  const toggleSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
    setPage(1);
  };

  // Print / Excel / PDF take every row that matches the search, in the order on screen, not just the page shown
  const report = () => {
    const cols = columns.filter((c) => c.sortable !== false || c.text);
    const cell = (c, row) => {
      const shown = c.render ? c.render(row, { reload }) : null;
      const text = typeof shown === 'string' || typeof shown === 'number' ? String(shown) : cellText(c, row);
      return c.align === 'right' ? figure(text) : text;
    };
    return { heading: headingOf(exportTitle, params), head: cols.map((c) => c.header), rows: filtered.map((row) => cols.map((c) => cell(c, row))) };
  };

  if (error && !rows) return <Alert tone="danger">{error}</Alert>;
  if (!rows) return <Loader label="Loading" />;

  return (
    <div className="data-table">
      {error && <Alert tone="danger">{error}</Alert>}
      {truncated && <Alert tone="info">Only the first {rows.length.toLocaleString('en-IN')} rows are shown. Choose fewer dates or one location to see the rest.</Alert>}
      {exportTitle && !serverSide && <ReportActions name={exportTitle} getReport={report} excel={exportExcel} disabled={!filtered.length} />}
      <div className="data-table__bar">
        <label className="data-table__show">
          Show
          <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} aria-label="Entries per page">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          entries
        </label>
        <label className="data-table__search">
          Search:
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </label>
      </div>

      <div className="data-table__scroll">
        <table className="data-table__table">
          <thead>
            <tr>
              {columns.map((c) => {
                const sortable = c.sortable !== false;
                const active = sort.key === c.key;
                const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th key={c.key} scope="col" className={`data-table__th--${c.align || 'left'}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {sortable ? (
                      <button type="button" className="data-table__sort" onClick={() => toggleSort(c.key)}>
                        {c.header}
                        <Icon size={13} aria-hidden="true" className={active ? 'is-active' : ''} />
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={columns.length} className="data-table__empty">{search ? 'No matching records found.' : emptyMessage}</td></tr>
            ) : visible.map((row) => (
              <tr key={row[rowKey]}>
                {columns.map((c) => (
                  <td key={c.key} className={`data-table__td--${c.align || 'left'}`}>
                    {c.render ? c.render(row, { reload }) : cellText(c, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="data-table__footer">
        <p className="data-table__info">
          {count === 0 ? 'Showing 0 entries' : `Showing ${(start + 1).toLocaleString('en-IN')} to ${(start + visible.length).toLocaleString('en-IN')} of ${count.toLocaleString('en-IN')} entries`}
          {!serverSide && filtered.length !== rows.length && ` (filtered from ${rows.length} total entries)`}
        </p>
        <nav className="data-table__pages" aria-label="Pages">
          <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>Prev</button>
          {pageButtons(current, pages).map((n, i, all) => (
            <span key={n} className="data-table__page-wrap">
              {i > 0 && n - all[i - 1] > 1 && <span className="data-table__gap">…</span>}
              <button type="button" className={n === current ? 'is-current' : ''} aria-current={n === current ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
            </span>
          ))}
          <button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
        </nav>
      </div>
    </div>
  );
}
