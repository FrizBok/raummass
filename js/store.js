/* Bilder liegen in IndexedDB (localStorage wäre zu klein). Im Projekt steht nur der Schlüssel. */
(() => {
const RM = globalThis.RM ??= {};
let db; const mem = new Map(); // Ersatz, falls der Browser IndexedDB sperrt
const ready = new Promise(ok => {
  try { const r = indexedDB.open('raummass', 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); r.onsuccess = () => { db = r.result; ok(); }; r.onerror = r.onblocked = () => ok(); } catch { ok(); }
});
const tx = async (mode, fn) => { await ready; return new Promise((ok, no) => { const t = db.transaction('img', mode), q = fn(t.objectStore('img')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
const img = {
  async put(data) { const k = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); await ready; if (db) await tx('readwrite', s => s.put(data, k)); else mem.set(k, data); return k; },
  async get(k) { await ready; return db ? tx('readonly', s => s.get(k)) : mem.get(k); },
  async keep(keys) { await ready; if (db) for (const k of await tx('readonly', s => s.getAllKeys())) if (!keys.has(k)) await tx('readwrite', s => s.delete(k)); },
  persistent: async () => { await ready; return !!db; },
};
// Bilddatei verkleinern und als JPEG ablegen (dreht Handyfotos dabei richtig herum)
async function shrink(file, max, q = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const i = new Image(); await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(new Error('Bild')); i.src = url; });
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', q), w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
const isJpeg = s => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
Object.assign(RM, { img, shrink, isJpeg });
})();
