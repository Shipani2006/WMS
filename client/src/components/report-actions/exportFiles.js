/**
 * Excel and PDF files made in the browser from a report's rows. No library and nothing imported, so it can be tested on its own.
 * A report is { heading: [line, ...], head: [text, ...], rows: [[text | number, ...], ...] }.
 */
const enc = new TextEncoder();

// ---------------- Excel: the few XML parts of an .xlsx, zipped without compression ----------------
const xml = (v) => String(v).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const le = (...fields) => {
  const out = [];
  for (const [value, size] of fields) for (let i = 0; i < size; i += 1) out.push((value >>> (8 * i)) & 0xff);
  return new Uint8Array(out);
};

function zip(files) {
  const body = []; const directory = []; let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name); const data = enc.encode(text); const crc = crc32(data);
    const sizes = [[crc, 4], [data.length, 4], [data.length, 4], [n.length, 2], [0, 2]];
    const local = join([le([0x04034b50, 4], [20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], ...sizes), n, data]);
    directory.push(join([le([0x02014b50, 4], [20, 2], [20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], ...sizes, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), n]));
    body.push(local); offset += local.length;
  }
  const dir = join(directory);
  return join([...body, dir, le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [dir.length, 4], [offset, 4], [0, 2])]);
}

const column = (i) => (i < 26 ? '' : column(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

export function toXlsx({ heading = [], head, rows }) {
  const lines = [...heading.map((h) => ({ cells: [h], bold: true })), { cells: head, bold: true }, ...rows.map((cells) => ({ cells }))];
  const sheet = lines.map((line, r) => `<row r="${r + 1}">${line.cells.map((v, c) => {
    const at = `r="${column(c)}${r + 1}"${line.bold ? ' s="1"' : ''}`;
    return typeof v === 'number' && Number.isFinite(v) ? `<c ${at}><v>${v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(v ?? '')}</t></is></c>`;
  }).join('')}</row>`).join('');
  const widths = head.map((h, c) => Math.min(45, Math.max(10, String(h).length + 2, ...rows.slice(0, 200).map((r) => String(r[c] ?? '').length + 2))));
  const ns = 'http://schemas.openxmlformats.org';
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${top}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`],
    ['_rels/.rels', `${top}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${top}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${top}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${top}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${top}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet}</sheetData></worksheet>`],
  ]);
}

// ---------------- PDF: A4 landscape, Courier (every letter is 0.6 of the size wide, so columns line up exactly) ----------------
const PAGE = { w: 842, h: 595, margin: 24 };
// the built-in PDF fonts hold Latin letters only
const latin = (v) => String(v ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/\s+/g, ' ').replace(/[^\x20-\x7e]/g, '?');
const pdfText = (s) => s.replace(/[\\()]/g, '\\$&');

function wrap(text, width) {
  const out = [];
  let rest = text;
  while (rest.length > width) {
    const space = rest.lastIndexOf(' ', width);
    const cut = space > width / 2 ? space : width;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  out.push(rest);
  return out;
}

export function toPdf({ heading = [], head, rows }) {
  const table = [head, ...rows].map((r) => head.map((_, c) => latin(r[c])));
  const room = PAGE.w - PAGE.margin * 2;
  let widths = head.map((_, c) => Math.max(1, ...table.map((r) => r[c].length)));
  // long columns are wrapped, not cut: narrow them until the table is readable at 5 points or more
  let cap = Math.max(...widths);
  const chars = () => widths.reduce((n, w) => n + w + 1, 0);
  while (room / (chars() * 0.6) < 5 && cap > 6) { cap -= 1; widths = widths.map((w) => Math.min(w, cap)); }
  const size = Math.min(8, room / (chars() * 0.6));
  const step = size * 1.35;

  const pages = [];
  let lines; let y;
  const write = (text, x, bold, at = size) => lines.push(`BT /F${bold ? 2 : 1} ${at.toFixed(2)} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfText(text)}) Tj ET`);
  const rule = () => lines.push(`0.5 w ${PAGE.margin} ${(y + step - 2).toFixed(2)} m ${PAGE.w - PAGE.margin} ${(y + step - 2).toFixed(2)} l S`);
  const row = (cells, bold) => {
    const parts = cells.map((v, c) => wrap(v, widths[c]));
    const height = Math.max(...parts.map((p) => p.length));
    if (y - (height - 1) * step < PAGE.margin) newPage();
    for (let i = 0; i < height; i += 1) {
      let x = PAGE.margin;
      parts.forEach((p, c) => { if (p[i]) write(p[i], x, bold); x += (widths[c] + 1) * size * 0.6; });
      y -= step;
    }
  };
  function newPage() {
    lines = []; pages.push(lines);
    y = PAGE.h - PAGE.margin - 10;
    heading.forEach((h) => { write(latin(h), PAGE.margin, true, 10); y -= 14; });
    y -= 4;
    row(table[0], true);
    rule();
    y -= 2;
  }
  newPage();
  table.slice(1).forEach((r) => row(r, false));

  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>'];
  const kids = pages.map((content, i) => {
    const stream = `${content.join('\n')}\nBT /F1 7 Tf ${PAGE.w - 90} 12 Td (Page ${i + 1} of ${pages.length}) Tj ET`;
    const id = objects.length + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id + 1} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    return `${id} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`;
  // everything is plain ASCII, so a character offset is a byte offset
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc.encode(pdf);
}
