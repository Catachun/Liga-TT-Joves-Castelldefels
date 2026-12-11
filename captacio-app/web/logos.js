// Busca el logo d'una empresa: Wikidata/Wikimedia Commons (marques conegudes) i la icona de la seva web.
// Sempre es mostren com a opcions: qui prepara el dossier tria la bona (o en puja una).
const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
const COMMONS = "https://commons.wikimedia.org/w/api.php?format=json&origin=*&action=query&prop=imageinfo&iiprop=url&iiurlwidth=800&titles=";

async function json(u) { const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
async function blob(u) { const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); const b = await r.blob(); if (!/^image\//.test(b.type) || b.size < 300) throw new Error("no és una imatge"); return b; }

// El logo vigent: rang preferit o sense data de fi, i el més recent
function millorLogo(claims) {
  const ok = claims.filter(c => c.mainsnak?.datavalue);
  const vigent = ok.filter(c => c.rank === "preferred" || !c.qualifiers?.P582);
  const cand = (vigent.length ? vigent : ok).slice().sort((a, b) => (b.qualifiers?.P580?.[0]?.datavalue?.value?.time || "").localeCompare(a.qualifiers?.P580?.[0]?.datavalue?.value?.time || ""));
  return cand[0]?.mainsnak.datavalue.value || null;
}

export async function cercaLogos(nom, web) {
  const out = [];
  const net = String(nom || "").replace(/\s*\([^)]*\)/g, "").split(/\s[-–|]\s/)[0].trim();
  const tasques = [];
  if (net) tasques.push((async () => {
    const s = await json(WD + "action=wbsearchentities&type=item&limit=7&language=es&uselang=ca&search=" + encodeURIComponent(net));
    const ids = (s.search || []).map(x => x.id); if (!ids.length) return;
    const e = await json(WD + "action=wbgetentities&props=claims|labels|descriptions&languages=ca|es|en&ids=" + ids.join("|"));
    const amb = ids.map(id => ({ id, e: e.entities[id] })).filter(x => x.e?.claims?.P154).slice(0, 3);
    await Promise.all(amb.map(async ({ id, e: en }) => {
      const fitxer = millorLogo(en.claims.P154); if (!fitxer) return;
      const ii = await json(COMMONS + encodeURIComponent("File:" + fitxer));
      const pg = Object.values(ii.query?.pages || {})[0]; const u = pg?.imageinfo?.[0]?.thumburl || pg?.imageinfo?.[0]?.url; if (!u) return;
      const b = await blob(u);
      const etq = (en.labels.ca || en.labels.es || en.labels.en || {}).value || "";
      const desc = (en.descriptions?.ca || en.descriptions?.es || en.descriptions?.en || {}).value || "";
      out.push({ b, url: URL.createObjectURL(b), font: "Wikipedia", text: [etq, desc].filter(Boolean).join(" · "), ordre: ids.indexOf(id) });
    }));
  })().catch(e => console.warn("Wikidata", e)));
  const dom = String(web || "").replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#\s]/)[0];
  if (dom && dom.includes(".")) tasques.push((async () => {
    const b = await blob("https://unavatar.io/" + encodeURIComponent(dom) + "?fallback=false");
    out.push({ b, url: URL.createObjectURL(b), font: "Web", text: "Icona de " + dom, ordre: 50 });
  })().catch(e => console.warn("Icona web", e)));
  await Promise.all(tasques);
  return out.sort((a, b) => a.ordre - b.ordre);
}
