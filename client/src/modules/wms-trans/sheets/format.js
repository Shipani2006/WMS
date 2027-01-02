// India date, the same as the server stamps and filters on (the UTC date is a day behind until 05:30)
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export const monthStart = () => `${today().slice(0, 8)}01`;
export const fmtDate = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
export const fmt = (n) => num(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Opens the browser print dialog for the `.wms-print` block that the screen renders while `setSlip` holds data. */
/**
 * Make sure every picture in the sheet is decoded before printing. The print
 * dialog opens a moment after the page is built, which is not long enough for
 * an image to load, and a photo that is not ready prints as a blank box.
 */
export async function readyImages(root = document, ms = 4000) {
  const imgs = [...root.querySelectorAll('.wms-print img, .bd img')];
  if (!imgs.length) return;
  await Promise.race([
    Promise.all(imgs.map((i) => (i.complete && i.naturalWidth ? i.decode?.() ?? null : new Promise((done) => {
      i.addEventListener('load', done, { once: true });
      i.addEventListener('error', done, { once: true });
    }))).map((p) => Promise.resolve(p).catch(() => {}))),
    new Promise((done) => setTimeout(done, ms)),
  ]);
}

export function printSlip(setSlip, data) {
  setSlip(data);
  return new Promise((done) => {
    setTimeout(async () => {
      await readyImages();
      document.body.classList.add('wms-printing');
      window.print();
      document.body.classList.remove('wms-printing');
      setSlip(null);
      done();
    }, 80);
  });
}
