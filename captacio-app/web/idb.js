// Petit magatzem clau-valor al mòbil (IndexedDB): logos de les empreses i còpia de la plantilla del dossier.
const DB = "captacio_ttj", ST = "kv";
let obert;
function obre() {
  return obert ||= new Promise((ok, ko) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { obert = null; ko(r.error); };
  });
}
export async function idbGet(k) {
  const db = await obre();
  return new Promise((ok, ko) => { const r = db.transaction(ST).objectStore(ST).get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}
export async function idbSet(k, v) {
  const db = await obre();
  return new Promise((ok, ko) => {
    const t = db.transaction(ST, "readwrite"), s = t.objectStore(ST);
    v === undefined || v === null ? s.delete(k) : s.put(v, k);
    t.oncomplete = () => ok(); t.onerror = () => ko(t.error);
  });
}
