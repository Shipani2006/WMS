export const today = () => new Date().toISOString().slice(0, 10);
export const monthStart = () => `${today().slice(0, 8)}01`;
export const fmtDate = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
export const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Opens the browser print dialog for the `.wms-print` block that the screen renders while `setSlip` holds data. */
export function printSlip(setSlip, data) {
  setSlip(data);
  setTimeout(() => {
    document.body.classList.add('wms-printing');
    window.print();
    document.body.classList.remove('wms-printing');
    setSlip(null);
  }, 80);
}
