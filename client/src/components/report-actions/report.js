/** Turning what a screen shows into the { heading, head, rows } that Print, Excel and PDF use. */
export const COMPANY = 'CLARITAS RECYCLERS PRIVATE LIMITED';

const dmy = (iso) => String(iso).split('-').reverse().join('/');

/** The lines above the table: company, report name and the dates chosen. */
export function headingOf(title, { from, to, asOf } = {}) {
  const dates = from && to ? `From ${dmy(from)} To ${dmy(to)}` : asOf ? `As Of Date ${dmy(asOf)}` : '';
  return [COMPANY, title, dates].filter(Boolean);
}

/** A figure as Excel should hold it; anything that is not a plain figure stays text. */
export const figure = (text) => {
  const plain = String(text).replace(/,/g, '');
  return /^-?(0|[1-9]\d{0,11})(\.\d+)?$/.test(plain) ? Number(plain) : text;
};

/** The head and rows of a table on screen; merged cells keep their text once and leave the rest blank. */
export function fromTable(table) {
  const grid = [];
  [...table.rows].forEach((tr, r) => {
    grid[r] ||= [];
    let c = 0;
    for (const cell of tr.cells) {
      while (grid[r][c] !== undefined) c += 1;
      const text = cell.innerText.trim();
      const value = cell.tagName === 'TD' && getComputedStyle(cell).textAlign === 'right' ? figure(text) : text;
      for (let i = 0; i < cell.rowSpan; i += 1) {
        grid[r + i] ||= [];
        for (let j = 0; j < cell.colSpan; j += 1) grid[r + i][c + j] = i || j ? '' : value;
      }
      c += cell.colSpan;
    }
  });
  const width = Math.max(0, ...grid.map((row) => row.length));
  const [head = [], ...rows] = grid.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ''));
  return { head, rows };
}
