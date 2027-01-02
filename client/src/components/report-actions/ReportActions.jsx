/** Print, Excel and PDF buttons of a report. `getReport` is asked only when a button is pressed. */
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Button } from '../ui-kit';
import { toPdf, toXlsx } from './exportFiles';
import './ReportActions.css';

function save(bytes, type, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Prints the report alone, from a hidden frame, so nothing else of the screen lands on the paper. */
function print({ heading, head, rows }) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const style = doc.createElement('style');
  style.textContent = '@page{size:A4 landscape;margin:10mm} body{font:10px Arial,sans-serif;margin:0} h1{font-size:13px;margin:0 0 2px} p{margin:0 0 2px;font-weight:bold} table{width:100%;border-collapse:collapse;margin-top:6px} th,td{border:1px solid #555;padding:2px 4px;text-align:left} td.n{text-align:right} thead{display:table-header-group} tr{break-inside:avoid}';
  doc.head.appendChild(style);
  const add = (parent, tag, text = '') => { const el = doc.createElement(tag); el.textContent = text; parent.appendChild(el); return el; };
  heading.forEach((line, i) => add(doc.body, i ? 'p' : 'h1', line));
  const table = add(doc.body, 'table');
  const top = add(add(table, 'thead'), 'tr');
  head.forEach((h) => add(top, 'th', h));
  const body = add(table, 'tbody');
  rows.forEach((row) => { const tr = add(body, 'tr'); row.forEach((v) => { const td = add(tr, 'td', v); if (typeof v === 'number') td.className = 'n'; }); });
  frame.contentWindow.addEventListener('afterprint', () => frame.remove());
  setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); }, 50);
}

export default function ReportActions({ name, getReport, excel = true, disabled = false }) {
  const file = name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
  return (
    <div className="report-actions">
      <Button type="button" variant="secondary" size="sm" icon={Printer} disabled={disabled} onClick={() => print(getReport())}>Print</Button>
      {excel && <Button type="button" variant="secondary" size="sm" icon={FileSpreadsheet} disabled={disabled} onClick={() => save(toXlsx(getReport()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${file}.xlsx`)}>Excel</Button>}
      <Button type="button" variant="secondary" size="sm" icon={FileText} disabled={disabled} onClick={() => save(toPdf(getReport()), 'application/pdf', `${file}.pdf`)}>PDF</Button>
    </div>
  );
}
