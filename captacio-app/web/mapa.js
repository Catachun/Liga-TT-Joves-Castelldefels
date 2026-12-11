// Mapa i ruta de visites: Leaflet (OpenStreetMap) i coordenades amb Nominatim.
// Les coordenades es busquen una sola vegada (1 per segon, com demana Nominatim) i es guarden per a tot l'equip.
const CDN = ["https://cdn.jsdelivr.net/npm/", "https://unpkg.com/"];
const LEAFLET = "leaflet@1.9.4/dist/";
const CIUTAT = { "Castelldefels": "Castelldefels", "Gavà": "Gavà", "Viladecans": "Viladecans", "Sant Boi": "Sant Boi de Llobregat", "El Prat": "El Prat de Llobregat", "Begues": "Begues" };
const ZONA = "1.80,41.47,2.20,41.22"; // Baix Llobregat (oest, nord, est, sud)

let carrega = null;
export function carregaLeaflet() {
  return carrega ||= (async () => {
    if (window.L) return window.L;
    let err;
    for (const c of CDN) {
      try {
        await new Promise((ok, ko) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = c + LEAFLET + "leaflet.css"; l.onload = ok; l.onerror = ko; document.head.appendChild(l); });
        await new Promise((ok, ko) => { const s = document.createElement("script"); s.src = c + LEAFLET + "leaflet.js"; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
        if (window.L) return window.L;
      } catch (e) { err = e; }
    }
    throw err || new Error("No s'ha pogut carregar el mapa");
  })().catch(e => { carrega = null; throw e; });
}

export const clauPoble = p => String(p || "altres").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

async function nominatim(q) {
  const u = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=es&bounded=1&accept-language=ca&email=ettcastelldefels%40gmail.com&viewbox=" + ZONA + "&q=" + encodeURIComponent(q);
  const r = await fetch(u);
  if (r.status === 429) throw new Error("massa peticions");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  return j[0] ? [Math.round(+j[0].lat * 1e5) / 1e5, Math.round(+j[0].lon * 1e5) / 1e5] : null;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
// Busca les coordenades d'un contacte. Torna [lat, lng] o 0 (no s'ha trobat). Fa fins a 3 consultes, una per segon.
export async function localitza(i) {
  const ciutat = CIUTAT[i.p] || "";
  const a = String(i.a || "").replace(/\bs\/n\b/gi, "").replace(/\s+/g, " ").trim().replace(/,\s*$/, "");
  const senseNum = a.replace(/,?\s*\d+[\w\-\/]*(\s*[-–]\s*\d+)?\s*$/, "").trim();
  const proves = [];
  if (a) proves.push([a, ciutat].filter(Boolean).join(", "));
  if (senseNum && senseNum !== a) proves.push([senseNum, ciutat].filter(Boolean).join(", "));
  if (i.n && ciutat) proves.push(`${String(i.n).replace(/\s*\([^)]*\)/g, "")}, ${ciutat}`);
  for (let k = 0; k < proves.length; k++) {
    if (k) await espera(1100);
    const c = await nominatim(proves[k]);
    if (c) return c;
  }
  return 0;
}

// Distància aproximada en km
export function km(a, b) {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) * r / 2), y = (b[0] - a[0]) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}
// Ordena les parades pel veí més proper, començant des de l'origen (o la primera parada)
export function ordena(parades, origen) {
  const resta = parades.slice(), out = [];
  let cur = origen || resta[0]?.c;
  while (resta.length) {
    let mi = 0; resta.forEach((p, j) => { if (km(cur, p.c) < km(cur, resta[mi].c)) mi = j; });
    const p = resta.splice(mi, 1)[0]; out.push(p); cur = p.c;
  }
  return out;
}
// Enllaç a Google Maps amb la ruta (màxim 9 parades intermèdies + destí)
export function urlRuta(parades, origen) {
  const ll = c => c[0] + "," + c[1];
  const ps = parades.slice(0, 10);
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  if (origen) u.searchParams.set("origin", ll(origen));
  u.searchParams.set("destination", ll(ps[ps.length - 1].c));
  if (ps.length > 1) u.searchParams.set("waypoints", ps.slice(0, -1).map(p => ll(p.c)).join("|"));
  u.searchParams.set("travelmode", "driving");
  return u.toString();
}
