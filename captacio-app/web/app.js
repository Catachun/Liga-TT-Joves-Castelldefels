import { createStore, DEMO } from "./store.js";
import { idbGet, idbSet } from "./idb.js";
import { NIVELLS, EXTRES, SECTORS, sectorDe, nivellDe, CARRECS, CARREC_DEFECTE, NOMS_COMPLETS } from "./dossier-textos.js";
import { PLANTILLES, IDIOMA_DEFECTE, textPlantilla } from "./plantilles.js";
import { PROGRAMES, programesDe, CLUB, CARREC_SIGNA } from "./programes.js";

// ───────────── Constants ─────────────
const ESTATS = ["Per contactar", "Email enviat", "Trucat", "Reunió", "Interessat", "Col·labora", "Descartat"];
const COLOR = { "Per contactar": "#9CA3AF", "Email enviat": "#3B82F6", "Trucat": "#0EA5E9", "Reunió": "#D9A400", "Interessat": "#7B2FBE", "Col·labora": "#16A34A", "Descartat": "#DC2626" };
const TANCATS = ["Col·labora", "Descartat"];
const TIPUS = { E: { nom: "Empreses", un: "Empresa" }, N: { nom: "Entitats", un: "Entitat" }, S: { nom: "Escoles", un: "Escola" } };
const POBLES = ["Castelldefels", "Gavà", "Viladecans", "Sant Boi", "El Prat", "Begues"];
const ORDRE_G = { "Molt gran": 0, "Gran": 1, "Mitjana": 2, "Alta": 0, "Baixa": 2, "Pública": 0, "Concertada": 1, "Privada": 2 };
const PAGE = 40;
// El que pots apuntar en una fitxa. «seg» = proper pas proposat; «dies» = quan hi tornem per defecte.
const ACCIONS = [
  { k: "trucat", ico: "📞", txt: "He trucat", estat: "Trucat", seg: "Tornar a trucar", dies: "3", ph: "Ex.: He parlat amb la Marta. Ho miren i em diuen alguna cosa." },
  { k: "correu", ico: "✉️", txt: "He enviat un correu", estat: "Email enviat", seg: "Trucar per saber si l'han rebut", dies: "7", ph: "Ex.: Enviat el dossier i el cartell a info@…" },
  { k: "reunio", ico: "🤝", txt: "Hem quedat per parlar", estat: "Reunió", seg: "Fer la reunió", dies: "7", ph: "Ex.: Dijous a les 18 h al seu despatx, amb en Joan." },
  { k: "interes", ico: "👍", txt: "Estan interessats", estat: "Interessat", seg: "Enviar la proposta", dies: "3", ph: "Ex.: Els interessa per al Grup de Dones." },
  { k: "collab", ico: "🏆", txt: "Col·laboren!", estat: "Col·labora", final: true, ph: "Ex.: Patrocini per a tota la temporada." },
  { k: "no", ico: "✖️", txt: "No els interessa", estat: "Descartat", final: true, ph: "Ex.: Ara no fan patrocinis. Tornar-ho a provar l'any que ve." },
  { k: "nota", ico: "📝", txt: "Només vull apuntar una cosa", nomesNota: true, ph: "Escriu el que vulguis recordar." }
];
const QUAN = [["1", "Demà"], ["3", "En 3 dies"], ["7", "En 1 setmana"], ["14", "En 2 setmanes"], ["cap", "Sense data"], ["altra", "Una altra data…"]];
const AJUDA_KEY = "captacio_ajuda_ok";

// ───────────── Estat de l'app ─────────────
const S = {
  store: null, user: null, noms: [], equip: { membres: {}, admins: [] }, items: [], extra: [], seg: {}, act: [], versio: null,
  vista: "inici", tipus: "E", q: "", filtre: "", resp: "", poble: "", estat: "", extraF: "", n: PAGE,
  fitxa: null, sheet: null, dos: null, plantInfo: undefined, skipPop: false, carregat: false,
  esc: null, prop: null, cartera: [], sp: null, geo: null, mapa: null, setmana: [], objectius: null, editaObj: false
};

// ───────────── Utilitats ─────────────
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = v => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const pad = n => String(n).padStart(2, "0");
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const avui = () => isoLocal(new Date());
const sumaDies = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
const dataD = iso => new Date(iso.length <= 10 ? iso + "T12:00:00" : iso);
const fmtData = iso => iso ? dataD(iso).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "";
const fmtDia = iso => iso ? dataD(iso).toLocaleDateString("ca-ES", { weekday: "short", day: "numeric", month: "numeric" }) : "";
const fmtQuan = iso => { if (!iso) return ""; const d = new Date(iso); const dies = Math.floor((Date.now() - d) / 864e5); if (dies === 0) return "avui " + d.toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit" }); if (dies === 1) return "ahir"; if (dies < 7) return "fa " + dies + " dies"; return fmtData(iso); };
const chip = e => `<span class="chip" style="--c:${COLOR[e] || "#9CA3AF"}">${esc(e || "Per contactar")}</span>`;
const all = () => [...S.items, ...S.extra];
const byId = id => all().find(i => i.id === id);
const segOf = id => S.seg[id] || {};
const estatOf = id => segOf(id).estat || "Per contactar";
const val = (it, k) => (segOf(it.id)[k] ?? it[k] ?? "");
const meu = i => segOf(i.id).responsable === S.user.name;
const quanToca = iso => { if (!iso) return { cls: "", txt: "" }; const d = avui(); return iso < d ? { cls: "tard", txt: "Endarrerit · " + fmtDia(iso) } : iso === d ? { cls: "hui", txt: "Avui" } : { cls: "", txt: fmtDia(iso) }; };
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), 2600); }
function telLinks(tel) {
  const nums = String(tel || "").split(/[\/,;]| o /).map(s => s.replace(/[^\d+]/g, "")).filter(n => n.replace(/\D/g, "").length >= 9);
  return nums.map(n => { const d = n.replace(/\D/g, ""); const loc = d.startsWith("34") && d.length === 11 ? d.slice(2) : d; return { tel: n, mobil: /^[67]\d{8}$/.test(loc), wa: "34" + loc }; });
}
const mails = m => String(m || "").match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || [];
const lsGet = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const dilluns = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString(); };
const nomRemitent = () => lsGet("dos_nomc") || NOMS_COMPLETS[S.user.name] || S.user.name;
const telRemitent = () => lsGet("dos_tel") || "";
const eurN = n => (Math.round(+n || 0)).toLocaleString("ca-ES") + " €";
const sumaAny = iso => { const d = dataD(iso); d.setFullYear(d.getFullYear() + 1); return isoLocal(d); };
const diesFins = iso => Math.round((dataD(iso) - dataD(avui())) / 864e5);
// Tipus d'activitat (per als objectius). Les antigues no el porten: es dedueix de la nota.
function tipusAct(a) {
  if (a.tipus) return a.tipus;
  const n = a.nota || "";
  return /^He trucat/.test(n) ? "trucada" : /^He enviat un correu|^✉️|^💬/.test(n) ? "correu" : /^Hem quedat/.test(n) ? "reunio" : /^Estan interessats/.test(n) ? "interes"
    : /^Col·laboren/.test(n) ? "collab" : /^No els interessa/.test(n) ? "no" : /^📄/.test(n) ? "proposta" : "altres";
}
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} };

// ───────────── Filtres ─────────────
function extraOpcions(t) {
  if (t === "E") return [["", "Totes les mides"], ["Molt gran", "Molt grans"], ["Gran", "Grans"], ["Mitjana", "Mitjanes"]];
  if (t === "N") return [["", "Tots els col·lectius"], ...[...new Set(all().filter(i => i.t === "N").map(i => i.c).filter(Boolean))].sort().map(c => [c, c.replace(/ \(.*\)/, "")])];
  return [["", "Tots els tipus"], ["Pública", "Públiques"], ["Concertada", "Concertades"], ["Privada", "Privades"], ["sec", "Amb ESO, Batx o FP"]];
}
function filtrats() {
  const q = norm(S.q).trim();
  return all().filter(i => {
    const sg = segOf(i.id);
    if (S.resp) { if (sg.responsable !== S.resp) return false; }
    else if (i.t !== S.tipus) return false;
    if (S.filtre === "f1" && !i.f1) return false;
    if (S.filtre === "lliures" && sg.responsable) return false;
    if (S.filtre === "meus" && sg.responsable !== S.user.name) return false;
    if (S.poble && i.p !== S.poble) return false;
    if (S.estat && (sg.estat || "Per contactar") !== S.estat) return false;
    if (S.extraF && !S.resp) {
      if (S.extraF === "sec") { if (!/ESO|Batx|FP/.test(i.c || "")) return false; }
      else if (i.t === "N" ? i.c !== S.extraF : i.g !== S.extraF) return false;
    }
    if (q && !norm([i.n, i.c, i.p, i.a, sg.responsable, i.pc].join(" ")).includes(q)) return false;
    return true;
  }).sort((a, b) => (b.f1 ? 1000 - b.f1 : 0) - (a.f1 ? 1000 - a.f1 : 0) || (ORDRE_G[a.g] ?? 5) - (ORDRE_G[b.g] ?? 5) || a.n.localeCompare(b.n, "ca"));
}

// ───────────── Render ─────────────
function render() {
  $("#user").textContent = S.user ? S.user.name : "";
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.v === S.vista));
  const m = $("#main");
  if (!S.carregat) { m.innerHTML = `<div class="buit">Carregant…</div>`; return; }
  if (!S.items.length && S.vista !== "mes") { m.innerHTML = buitBase(); return; }
  m.innerHTML = S.vista === "inici" ? vInici() : S.vista === "buscar" ? vBuscar() : S.vista === "equip" ? vEquip() : S.vista === "cartera" ? vCartera() : vMes();
}
function buitBase() {
  return `<div class="card"><h2>Encara no hi ha dades</h2><p>${S.user?.admin ? "Ves a <b>Més → Importar dades</b> i tria el fitxer <i>captacio_dades_inicials.json</i>." : "En David encara ha de carregar les dades. Torna-ho a provar més tard."}</p>
  ${S.user?.admin ? `<button class="btn" data-go="mes">Anar a importar</button>` : ""}</div>`;
}
function ajuda(ambTancar) {
  return `<div class="ajuda">
    <h3>Com funciona</h3>
    <ol>
      <li><b>Busca</b> una empresa, entitat o escola.</li>
      <li>Prem <b>«Me'l quedo»</b>. Així l'equip sap que el portes tu.</li>
      <li><b>Truca o escriu</b> amb els botons de la fitxa.</li>
      <li>Prem <b>«Apuntar què ha passat»</b>. L'app et recordarà quan hi has de tornar.</li>
    </ol>
    <button class="btn groc" data-go="buscar">🔍 Buscar contactes</button>
    ${ambTancar ? `<button class="btn-link clar" data-ajuda-ok>Entesos, amaga-ho</button>` : ""}
  </div>`;
}
function feed(llista) {
  return llista.map(a => `<button class="ev" data-id="${esc(a.contacteId)}">
    <div class="ev-top"><span><b>${esc(a.qui)}</b> · ${esc(a.nom)}</span>${a.estat ? chip(a.estat) : ""}</div>
    ${a.nota ? `<div class="ev-nota">${esc(a.nota)}</div>` : ""}<div class="ev-quan">${fmtQuan(a.quan)}</div></button>`).join("") || `<div class="buit">Encara no hi ha moviments.</div>`;
}
function tasca(i) {
  const sg = segOf(i.id), q = quanToca(sg.properPasData), h = sg.reunio?.hora && sg.reunio.data === sg.properPasData ? " · " + sg.reunio.hora : "";
  return `<button class="fila" data-id="${esc(i.id)}">
    <div class="f-top"><span class="f-nom">${esc(i.n)}</span>${q.txt ? `<span class="dbadge ${q.cls}">${esc(q.txt + h)}</span>` : ""}</div>
    <div class="f-pp">→ ${esc(sg.properPas || "Decidir què fer")}</div>
    <div class="f-sub">${esc(i.p || "")} · ${esc(estatOf(i.id))}</div>
  </button>`;
}
function vInici() {
  const meus = all().filter(meu), d = avui();
  const actius = meus.filter(i => !TANCATS.includes(estatOf(i.id)));
  const toca = actius.filter(i => segOf(i.id).properPasData && segOf(i.id).properPasData <= d)
    .sort((a, b) => segOf(a.id).properPasData.localeCompare(segOf(b.id).properPasData));
  const resta = actius.filter(i => !toca.includes(i))
    .sort((a, b) => (segOf(a.id).properPasData || "9999").localeCompare(segOf(b.id).properPasData || "9999") || a.n.localeCompare(b.n, "ca"));
  const tancats = meus.filter(i => TANCATS.includes(estatOf(i.id)));
  const resum = toca.length ? `Avui tens <b>${toca.length}</b> ${toca.length === 1 ? "cosa" : "coses"} per fer.`
    : meus.length ? "Avui no tens res pendent. 👌" : "Encara no portes cap contacte.";
  return `
  <h1 class="hola">Hola, ${esc(S.user.name)} 👋</h1>
  <p class="intro">${resum}</p>
  ${!meus.length ? ajuda(false) : !lsGet(AJUDA_KEY) ? ajuda(true) : ""}
  ${toca.length ? `<h2>Et toca</h2><div class="llista">${toca.map(tasca).join("")}</div>` : ""}
  ${spRenovar().length ? `<h2>Sponsors per renovar</h2><div class="llista">${spRenovar().map(spFila).join("")}</div>` : ""}
  ${resta.length ? `<h2>Els teus contactes <small>${resta.length}</small></h2><div class="llista">${resta.map(tasca).join("")}</div>` : ""}
  ${tancats.length ? `<details class="plegat"><summary>Tancats (${tancats.length})</summary><div class="llista">${tancats.map(fila).join("")}</div></details>` : ""}
  <h2>Què ha fet l'equip</h2>
  <div class="feed">${feed(S.act.slice(0, 6))}</div>
  ${S.act.length > 6 ? `<button class="btn sec" data-go="equip">Veure-ho tot</button>` : ""}`;
}
function fila(i) {
  const sg = segOf(i.id), e = estatOf(i.id);
  const sub = [i.p, i.t === "N" ? (i.c || "").replace(/ \(.*\)/, "") : [i.g, i.c].filter(Boolean).join(" · ")].filter(Boolean).join(" · ");
  const qui = sg.responsable ? `<span class="resp">👤 ${sg.responsable === S.user.name ? "Tu" : esc(sg.responsable)}</span>` : `<span class="lliure">Lliure</span>`;
  return `<button class="fila" data-id="${esc(i.id)}">
    <div class="f-top"><span class="f-nom">${i.f1 ? `<span class="star">★</span> ` : ""}${esc(i.n)}</span>${chip(e)}</div>
    <div class="f-sub">${S.resp ? esc(TIPUS[i.t]?.un) + " · " : ""}${esc(sub)}</div>
    <div class="f-seg">${qui}${sg.properPas && !TANCATS.includes(e) ? `<span class="pp">→ ${esc(sg.properPas)}${sg.properPasData ? " · " + esc(fmtDia(sg.properPasData)) : ""}</span>` : ""}</div>
  </button>`;
}
function vBuscar() {
  const llista = filtrats(), cnt = t => all().filter(i => i.t === t).length;
  const pobles = S.tipus === "N" || S.resp ? [...POBLES, "Comarcal"] : POBLES;
  const fchip = (k, txt) => `<button class="fchip ${S.filtre === k ? "on" : ""}" data-filtre="${k}">${txt}</button>`;
  const sel = (f, opts) => `<label class="fchip sel ${S[f] ? "on" : ""}"><select data-f="${f}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${S[f] === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  const nom = S.resp ? (S.resp === S.user.name ? "contactes teus" : `contactes de ${S.resp}`) : TIPUS[S.tipus].nom.toLowerCase();
  return `
  <input id="cerca" class="cerca" type="search" enterkeyhint="search" placeholder="🔍  Escriu un nom, poble o sector…" value="${esc(S.q)}">
  ${S.resp ? `<div class="filtre-actiu"><span>👤 ${S.resp === S.user.name ? "<b>Els teus contactes</b>" : `Contactes de <b>${esc(S.resp)}</b>`}</span><button data-treu-resp>✕ Treure</button></div>`
    : `<div class="seg">${Object.entries(TIPUS).map(([k, v]) => `<button data-tipus="${k}" class="${S.tipus === k ? "on" : ""}">${v.nom}<small>${cnt(k).toLocaleString("ca-ES")}</small></button>`).join("")}</div>`}
  <div class="fchips">
    ${fchip("", "Tots")}${S.tipus === "E" && !S.resp ? fchip("f1", "★ Prioritàries") : ""}${S.resp ? "" : fchip("lliures", "Lliures") + fchip("meus", "Els meus")}
    ${sel("poble", [["", "📍 Poble"], ...pobles.map(p => [p, p])])}
    ${sel("estat", [["", "Estat"], ...ESTATS.map(e => [e, e])])}
    ${S.resp ? "" : sel("extraF", extraOpcions(S.tipus))}
  </div>
  <div class="compte-fila"><div class="compte">${llista.length.toLocaleString("ca-ES")} ${esc(nom)}${S.filtre === "lliures" ? " que no porta ningú" : ""}${S.tipus === "E" && !S.resp && !S.filtre ? " · primer les prioritàries ★" : ""}</div>${llista.length ? `<button class="btn-mapa" data-mapa>🗺️ Mapa</button>` : ""}</div>
  <div class="llista">${llista.slice(0, S.n).map(fila).join("") || `<div class="buit">No hi ha cap resultat.<br><button class="btn-link" data-neteja>Treure els filtres</button></div>`}</div>
  ${llista.length > S.n ? `<button class="btn sec mes" data-more>Mostra'n més (${(llista.length - S.n).toLocaleString("ca-ES")})</button>` : ""}`;
}
function vEquip() {
  const per = S.noms.map(n => { const m = all().filter(i => segOf(i.id).responsable === n);
    return { n, tot: m.length, fet: m.filter(i => estatOf(i.id) !== "Per contactar").length, ok: m.filter(i => ["Reunió", "Interessat", "Col·labora"].includes(estatOf(i.id))).length }; });
  const comptes = t => { const c = {}; ESTATS.forEach(e => c[e] = 0); all().filter(i => i.t === t).forEach(i => c[estatOf(i.id)]++); return c; };
  const cE = comptes("E"), cN = comptes("N"), cS = comptes("S"), n = v => v ? v.toLocaleString("ca-ES") : "–";
  return `<h1>Equip</h1>
  ${cardSetmana()}
  ${cardDiners()}
  <h2>Contactes de cadascú</h2>
  <p class="intro">Toca un nom per veure els seus contactes.</p>
  <div class="persones">${per.map(p => `<button class="persona" data-resp="${esc(p.n)}"><b>${esc(p.n)}${p.n === S.user.name ? " (tu)" : ""}</b>
    <span class="gran">${p.tot}</span><span>${p.tot === 1 ? "contacte" : "contactes"}</span>
    <span class="petit">${p.fet} contactats · ${p.ok} amb reunió o més</span></button>`).join("")}</div>
  <h2>Últims moviments</h2>
  <div class="feed">${feed(S.act.slice(0, 60))}</div>
  <h2>Xifres</h2>
  <div class="card"><table class="t"><tr><th></th><th>Empreses</th><th>Entitats</th><th>Escoles</th></tr>
    ${ESTATS.map(e => `<tr><td>${chip(e)}</td><td>${n(cE[e])}</td><td>${n(cN[e])}</td><td>${n(cS[e])}</td></tr>`).join("")}</table></div>`;
}
function vMes() {
  return `<h1>Més</h1>
  ${ajuda(false)}
  <div class="card"><h3>Afegir un contacte nou</h3><p>Si trobes una empresa, entitat o escola que no surt a les llistes.</p><button class="btn" data-nou>+ Nou contacte</button></div>
  <div class="card"><h3>Posar-la a la pantalla del mòbil</h3><p><b>iPhone (Safari):</b> botó Compartir ⬆️ → «Afegeix a la pantalla d'inici».<br><b>Android (Chrome):</b> menú ⋮ → «Afegeix a la pantalla d'inici».</p></div>
  <div class="card"><h3>Descarregar en Excel</h3><p>Totes les llistes amb el seguiment actual.</p><button class="btn sec" data-export>Descarregar</button></div>
  ${S.user.admin ? cardEquip() : ""}
  ${S.user.admin ? cardPlantilla() : ""}
  ${S.user.admin ? `<div class="card"><h3>Mapa (admin)</h3><p>Busca la ubicació de tots els contactes perquè surtin al mapa. Es fa una sola vegada i serveix per a tot l'equip (uns 30 minuts; deixa l'app oberta).</p><button class="btn sec" data-mapa-tots>🗺️ Ubicar-los tots</button></div>` : ""}
  ${S.user.admin ? `<div class="card"><h3>Importar dades (admin)</h3><p>Fitxer <i>captacio_dades_inicials.json</i>. Substitueix les llistes base; el seguiment que ja hi ha no es perd.</p>
    <label class="toggle"><input type="checkbox" id="ambSeg" ${S.items.length ? "" : "checked"}> Importar també el seguiment del fitxer (només la primera vegada)</label>
    <input type="file" id="fitxer" accept=".json,application/json"><p class="petit">També serveix per carregar la cartera de sponsors (fitxer <i>cartera_sponsors.json</i>).</p><div class="petit">${S.versio ? "Versió actual: " + esc(String(S.versio).split("·")[0]) + " · " + S.items.length.toLocaleString("ca-ES") + " registres" : "Encara no hi ha dades."}</div></div>` : ""}
  <div class="card"><p>Has entrat com <b>${esc(S.user.email)}</b>${DEMO ? " · <b>MODE DEMO</b> (les dades només es guarden en aquest navegador)" : ""}.</p><button class="btn sec" data-sortir>Sortir</button></div>`;
}

function cardEquip() {
  const adm = S.equip.admins || [];
  const llista = Object.entries(S.equip.membres || {}).sort((a, b) => a[1].localeCompare(b[1], "ca") || a[0].localeCompare(b[0]));
  return `<div class="card"><h3>Qui pot entrar (admin)</h3>
    <p>Cal un compte de Google (Gmail o un correu amb compte de Google).</p>
    <div class="membres">${llista.map(([e, n]) => `<div class="membre"><div><b>${esc(n)}</b><span class="petit">${esc(e)}</span></div>${adm.includes(e) ? `<span class="petit">admin</span>` : `<button class="x" data-treu-membre="${esc(e)}" aria-label="Treure">✕</button>`}</div>`).join("")}</div>
    <label>Correu de Google</label><input id="mEmail" type="email" inputmode="email" autocomplete="off" placeholder="nom@gmail.com">
    <label>Nom que sortirà a l'app</label><input id="mNom" placeholder="Ex.: Queralt">
    <button class="btn" data-afegeix-membre>Afegir a l'equip</button></div>`;
}
async function desaEquip(eq, missatge) {
  try { await S.store.saveEquip(eq); S.equip = eq; S.noms = [...new Set(Object.values(eq.membres))]; if (!S.noms.includes(S.user.name)) S.noms.push(S.user.name); toast(missatge); render(); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
function afegeixMembre() {
  const e = $("#mEmail").value.trim().toLowerCase(), n = $("#mNom").value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return toast("Revisa el correu");
  if (!n) return toast("Falta el nom");
  desaEquip({ ...S.equip, membres: { ...S.equip.membres, [e]: n } }, `${n} ja pot entrar ✓`);
}
function treuMembre(e) {
  const n = S.equip.membres[e];
  if (!confirm(`Treure ${n} (${e})? Ja no podrà entrar a l'app. El que hagi apuntat es queda.`)) return;
  const m = { ...S.equip.membres }; delete m[e];
  desaEquip({ ...S.equip, membres: m }, `${n} ja no pot entrar`);
}

// ───────────── Fitxa ─────────────
async function obreFitxa(id, push = true) {
  const i = byId(id); if (!i) return;
  S.fitxa = id; if (push) history.pushState({ fitxa: id }, "");
  const sg = segOf(id), e = estatOf(id), tel = val(i, "tel"), mail = val(i, "mail"), pc = val(i, "pc");
  const tl = telLinks(tel), ml = mails(mail), q = quanToca(sg.properPasData), tancat = TANCATS.includes(e);
  const mapa = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([i.n, i.a, i.p].filter(Boolean).join(", "));
  const web = i.web ? (/^https?:/.test(i.web) ? i.web : "https://" + i.web) : "";
  const qui = !sg.responsable ? `<span>Encara no el porta ningú.</span><button class="btn mho" data-mho>🙋 Me'l quedo</button>`
    : (sg.responsable === S.user.name ? `<span>👤 <b>El portes tu</b></span>` : `<span>👤 El porta <b>${esc(sg.responsable)}</b></span>`) + `<button class="btn-link" data-canvia>Canviar</button>`;
  const f = $("#fitxa");
  f.innerHTML = `
  <div class="fx-cap"><button class="tornar" data-tanca aria-label="Tornar">←</button><div><div class="fx-tipus">${TIPUS[i.t].un}${i.f1 ? " · ★ Prioritària" : ""}${i.extra ? " · afegit per l'equip" : ""}</div><h2>${esc(i.n)}</h2><div class="f-sub">${esc([i.p, i.g, i.c].filter(Boolean).join(" · "))}</div></div></div>
  <div class="accions">
    ${tl[0] ? `<a class="acc" href="tel:${esc(tl[0].tel)}">📞<span>Trucar</span></a>` : ""}
    ${ml[0] ? `<button class="acc" data-escriu="correu">✉️<span>Correu</span></button>` : ""}
    ${tl.find(t => t.mobil) ? `<button class="acc" data-escriu="wa">💬<span>WhatsApp</span></button>` : ""}
    <a class="acc" href="${mapa}" target="_blank" rel="noopener">📍<span>Mapa</span></a>
    ${web ? `<a class="acc" href="${esc(web)}" target="_blank" rel="noopener">🌐<span>Web</span></a>` : ""}
  </div>
  ${!tl[0] && !ml[0] ? `<div class="avis-dades">No tenim telèfon ni correu. Si el trobes, prem «Corregir» a Dades i apunta'l.</div>` : ""}
  <div class="card situacio">
    <div class="sit-estat">${chip(e)}<span class="petit">${sg.ultimContacte ? "Últim moviment " + esc(fmtQuan(sg.ultimContacte)) : "Encara no s'hi ha fet res"}</span></div>
    <div class="sit-qui">${qui}</div>
    <div id="canvia" class="canvia fora"><select id="resp"><option value="">Ningú</option>${S.noms.map(n => `<option ${sg.responsable === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select><button class="btn petit-btn" data-desa-resp>Fet</button></div>
    ${tancat ? "" : `<div class="pp-box ${q.cls}"><span>Proper pas</span><b>${esc(sg.properPas || "Cap de previst")}</b>${q.txt ? `<em>${esc(q.txt)}${sg.reunio?.hora && sg.reunio.data === sg.properPasData ? " · " + esc(sg.reunio.hora) : ""}</em>` : ""}</div>`}
    ${!tancat && sg.reunio && sg.reunio.data === sg.properPasData && sg.reunio.data >= avui() ? `<div class="cal-fila"><span>📅 Afegir la reunió al calendari:</span><button class="btn-link" data-cal="ics">Del mòbil</button><a class="btn-link" href="${esc(gcalUrl(i, sg.reunio))}" target="_blank" rel="noopener">Google</a></div>` : ""}
    ${i.t === "E" && !TANCATS.includes(e) || i.t === "E" && sg.import ? `<div class="import-fila"><span>💶 Proposta</span><b>${sg.import ? eurN(sg.import) : "Sense import"}</b><button class="btn-link" data-import>Canviar</button></div>` : ""}
    <button class="btn apunta" data-apunta>✏️ Apuntar què ha passat</button>
  </div>
  ${i.t === "E" ? `<div class="card dos-card"><div class="dos-ico">📄</div><div><h3>Dossier per a aquesta empresa</h3><p class="petit">El dossier de patrocini amb el seu nom i el seu logo, a punt per enviar per WhatsApp o correu.</p><button class="btn groc" data-dos>Preparar el dossier</button></div></div>`
    : `<div class="card dos-card"><div class="dos-ico">📄</div><div><h3>Proposta per a ${i.t === "S" ? "aquesta escola" : "aquesta entitat"}</h3><p class="petit">${i.t === "S" ? "«Escoles a taula!» amb el nom de l'escola" : "Els grups del club que li encaixen, amb horaris i preus"}, en PDF i a punt per enviar.</p><button class="btn groc" data-prop>Preparar la proposta</button></div></div>`}
  ${e === "Col·labora" && i.t === "E" && !S.cartera?.some(x => x.contacteId === i.id) ? `<div class="card"><p>🏆 Col·laboren! Afegeix-los a la cartera de sponsors per portar el que els hem de donar i quan renoven.</p><button class="btn sec" data-sp-nou="${esc(i.id)}">Afegir a la cartera</button></div>` : ""}
  <div class="card">
    <div class="card-cap"><h3>Dades</h3><button class="btn-link" data-edita>Corregir</button></div>
    <div id="dades">
      ${i.a ? `<div class="dada"><span>Adreça</span>${esc(i.a)}</div>` : ""}
      <div class="dada"><span>Telèfon</span>${tl.length ? tl.map(t => `<a href="tel:${esc(t.tel)}">${esc(t.tel)}</a>`).join(" · ") : esc(tel) || "—"}</div>
      <div class="dada"><span>Correu</span>${ml.length ? ml.map(m => `<a href="mailto:${esc(m)}">${esc(m)}</a>`).join("<br>") : esc(mail) || "—"}</div>
      <div class="dada"><span>Persona de contacte</span>${esc(pc) || "—"}</div>
      ${i.web ? `<div class="dada"><span>Web</span><a href="${esc(web)}" target="_blank" rel="noopener">${esc(i.web)}</a></div>` : ""}
      ${i.tp ? `<div class="dada"><span>Tipus</span>${esc(i.tp)}</div>` : ""}
      ${i.nt ? `<div class="dada"><span>Notes</span>${esc(i.nt)}</div>` : ""}
      ${i.fn ? `<div class="dada"><span>Font</span>${i.fn.split(/\s*\|\s*|\s+/).filter(u => /^https?:/.test(u)).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 45))}</a>`).join("<br>") || esc(i.fn)}</div>` : ""}
    </div>
    <div id="edita" class="fora">
      <label>Telèfon</label><input id="eTel" inputmode="tel" value="${esc(tel)}">
      <label>Correu</label><input id="eMail" inputmode="email" value="${esc(mail)}">
      <label>Persona de contacte</label><input id="ePc" value="${esc(pc)}">
      <button class="btn" data-desa-dades>Desar les dades</button>
    </div>
  </div>
  <div class="card"><h3>Historial</h3><div id="hist" class="feed"><div class="buit">Carregant…</div></div></div>`;
  f.classList.add("on"); document.body.classList.add("noscroll"); if (push) f.scrollTop = 0;
  const h = await S.store.historial(id).catch(() => []);
  if (S.fitxa === id && $("#hist")) $("#hist").innerHTML = h.map(a => `<div class="ev"><div class="ev-top"><b>${esc(a.qui)}</b>${a.estat ? chip(a.estat) : ""}</div>${a.nota ? `<div class="ev-nota">${esc(a.nota)}</div>` : ""}<div class="ev-quan">${fmtQuan(a.quan)}</div></div>`).join("") || `<div class="buit">Encara no s'hi ha fet res.</div>`;
}
function tancaFitxa(back = true) {
  if (!S.fitxa) return;
  if (S.sheet) tancaSheet(false);
  if (S.dos) tancaDos(false);
  if (S.esc) tancaEsc(false);
  if (S.prop) tancaProp(false);
  S.sp = null;
  S.fitxa = null; $("#fitxa").classList.remove("on"); document.body.classList.remove("noscroll");
  if (back && history.state?.fitxa) { S.skipPop = true; history.back(); }
  const y = scrollY; render(); scrollTo(0, y);
}
async function guarda(id, seg, nota, estat = "", tipus = "") {
  const i = byId(id), now = new Date().toISOString();
  Object.assign(seg, { updatedBy: S.user.name, updatedAt: now });
  const act = nota != null ? { contacteId: id, nom: i.n, t: i.t, qui: S.user.name, quan: now, estat, nota, ...(tipus ? { tipus } : {}) } : null;
  await S.store.save(id, seg, act);
  S.seg[id] = { ...segOf(id), ...seg };
  if (act) S.act = [act, ...S.act];
}
async function meLQuedo() {
  const id = S.fitxa;
  try { await guarda(id, { responsable: S.user.name }, "Se l'ha quedat"); toast("Ara el portes tu ✓"); obreFitxa(id, false); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
async function desaResp() {
  const id = S.fitxa, v = $("#resp").value;
  if (v === (segOf(id).responsable || "")) { $("#canvia").classList.add("fora"); return; }
  try { await guarda(id, { responsable: v }, v ? `Ara el porta ${v}` : "Ja no el porta ningú"); toast("Fet ✓"); obreFitxa(id, false); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
async function desaDades() {
  const id = S.fitxa, i = byId(id), seg = {};
  [["tel", "#eTel"], ["mail", "#eMail"], ["pc", "#ePc"]].forEach(([k, sel]) => { const v = $(sel).value.trim(); if (v !== String(val(i, k))) seg[k] = v; });
  if (!Object.keys(seg).length) { $("#edita").classList.add("fora"); $("#dades").classList.remove("fora"); return; }
  try { await guarda(id, seg, "Ha corregit les dades de contacte"); toast("Dades desades ✓"); obreFitxa(id, false); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}

// ───────────── Apuntar què ha passat (full inferior) ─────────────
function obreSheet() { S.sheet = { acc: null, quan: null }; history.pushState({ fitxa: S.fitxa, sheet: 1 }, ""); renderSheet(); }
function tancaSheet(back = true) {
  if (!S.sheet) return;
  S.sheet = null; $("#sheet").classList.remove("on");
  if (back && history.state?.sheet) { S.skipPop = true; history.back(); }
}
function renderSheet() {
  const sh = $("#sheet"), a = ACCIONS.find(x => x.k === S.sheet.acc);
  if (!a) {
    sh.innerHTML = `<div class="sh-fons" data-tanca-sheet></div><div class="sh-panel">
      <div class="sh-cap"><h3>Què ha passat?</h3><button class="x" data-tanca-sheet aria-label="Tancar">✕</button></div>
      <div class="opcions">${ACCIONS.map(x => `<button class="opc" data-acc="${x.k}"><span>${x.ico}</span>${esc(x.txt)}</button>`).join("")}</div></div>`;
  } else {
    const sg = segOf(S.fitxa), proposta = a.seg || "";
    sh.innerHTML = `<div class="sh-fons" data-tanca-sheet></div><div class="sh-panel">
      <div class="sh-cap"><button class="x" data-acc-enrere aria-label="Enrere">←</button><h3>${a.ico} ${esc(a.txt)}</h3><button class="x" data-tanca-sheet aria-label="Tancar">✕</button></div>
      <label>${a.nomesNota ? "Què vols apuntar?" : "Vols afegir-hi algun detall? <small>(opcional)</small>"}</label>
      <textarea id="shNota" rows="3" placeholder="${esc(a.ph)}"></textarea>
      ${a.k === "reunio" ? `
        <label>Quin dia és la reunió?</label><input type="date" id="shRData" min="${avui()}" value="${sumaDies(2)}">
        <div class="dos-fila"><div><label>Hora <small>(opcional)</small></label><input type="time" id="shRHora"></div><div><label>On <small>(opcional)</small></label><input id="shRLloc" placeholder="Al seu despatx"></div></div>
        <p class="petit">Després la podràs afegir al calendari des de la fitxa.</p>` : a.final || a.nomesNota ? "" : `
        <label>Quan hi hem de tornar?</label>
        <div class="quan">${QUAN.map(([k, t]) => `<button class="qchip ${S.sheet.quan === k ? "on" : ""}" data-quan="${k}">${t}</button>`).join("")}</div>
        <input type="date" id="shData" class="${S.sheet.quan === "altra" ? "" : "fora"}" min="${avui()}">
        <label>Què toca llavors?</label>
        <input id="shPp" value="${esc(proposta || sg.properPas || "")}">`}
      ${a.final ? `<p class="petit">${a.k === "collab" ? "Genial! 🎉 Queda marcat com a col·laborador." : "Queda marcat com a descartat. Si canvia res, sempre ho pots tornar a apuntar."}</p>` : ""}
      <button class="btn" data-desa-sheet>Desar</button></div>`;
  }
  sh.classList.add("on");
}
async function desaSheet() {
  const id = S.fitxa, a = ACCIONS.find(x => x.k === S.sheet.acc), abans = segOf(id);
  const nota = $("#shNota").value.trim();
  if (a.nomesNota && !nota) return toast("Escriu alguna cosa");
  const seg = { ultimContacte: new Date().toISOString() };
  if (a.estat) seg.estat = a.estat;
  if (!abans.responsable) seg.responsable = S.user.name;
  if (a.final) { seg.properPas = ""; seg.properPasData = ""; }
  else if (a.k === "reunio") {
    const data = $("#shRData").value, hora = $("#shRHora").value, lloc = $("#shRLloc").value.trim();
    if (!data) return toast("Tria el dia de la reunió");
    seg.properPas = "Fer la reunió" + (lloc ? " · " + lloc : ""); seg.properPasData = data; seg.reunio = { data, hora, lloc };
  }
  else if (!a.nomesNota) {
    const q = S.sheet.quan;
    seg.properPas = $("#shPp").value.trim();
    seg.properPasData = q === "cap" ? "" : q === "altra" ? $("#shData").value : sumaDies(+q);
    if (q === "altra" && !seg.properPasData) return toast("Tria la data");
  }
  const b = $("[data-desa-sheet]"); b.disabled = true; b.textContent = "Desant…";
  try {
    const tip = { trucat: "trucada", correu: "correu", reunio: "reunio", interes: "interes", collab: "collab", no: "no", nota: "nota" }[a.k];
    const det = a.k === "reunio" ? `${fmtDia(seg.reunio.data)}${seg.reunio.hora ? " a les " + seg.reunio.hora : ""}${seg.reunio.lloc ? ", " + seg.reunio.lloc : ""}` : "";
    await guarda(id, seg, a.nomesNota ? nota : [a.txt, det, nota].filter(Boolean).join(" · "), a.estat && a.estat !== (abans.estat || "Per contactar") ? a.estat : "", tip);
    tancaSheet(); toast(seg.properPasData ? `Desat ✓ Te'l recordarem ${fmtDia(seg.properPasData)}` : "Desat ✓"); obreFitxa(id, false);
  } catch (e) { console.error(e); toast("No s'ha pogut desar: " + (e.code || e.message)); b.disabled = false; b.textContent = "Desar"; }
}

// ───────────── Dossier personalitzat per a una empresa ─────────────
const eurC = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " €";
const netejaNom = n => String(n || "").replace(/\s*\([^)]*\)\s*/g, " ").split(/\s[-–|]\s/)[0].replace(/\s+/g, " ").trim();
function salutacioDe(pc) {
  const n = netejaNom(String(pc || "").split(/[,;/|–-]/)[0]);
  return /^[A-ZÀ-Ý][a-zà-ÿ'·]+(\s[A-ZÀ-Ý][a-zà-ÿ'·]+){0,2}$/.test(n) ? n.split(" ")[0] : "";
}
function cardPlantilla() {
  const p = S.plantInfo;
  return `<div class="card"><h3>Dossier de patrocini (admin)</h3>
    <p>El PDF del dossier general (v3, 14 pàgines). L'app el fa servir per preparar el dossier de cada empresa.</p>
    <div class="petit">${p ? `Pujat ${esc(fmtData(p.pujat))} per ${esc(p.per || "")} · ${esc(p.nom || "")} · ${p.pagines ? p.pagines + " pàgines · " : ""}${((p.mida || 0) / 1048576).toFixed(1).replace(".", ",")} MB${p.pagines && p.pagines !== 14 ? ` <b style="color:#B91C1C">· No és el dossier v3: torna'l a pujar</b>` : ""}` : p === null ? "<b>Encara no s'ha pujat.</b>" : "Comprovant…"}</div>
    <label class="btn sec fitxer-btn">${p ? "Canviar el PDF" : "📤 Pujar el PDF del dossier"}<input type="file" class="input-plantilla" accept="application/pdf,.pdf" hidden></label></div>`;
}
async function carregaInfoPlantilla() {
  const abans = JSON.stringify(S.plantInfo ?? "?");
  try { S.plantInfo = await S.store.loadPlantillaInfo(); } catch (e) { console.error(e); if (S.plantInfo === undefined) S.plantInfo = null; }
  if (JSON.stringify(S.plantInfo ?? "?") === abans) return;
  if (S.vista === "mes" && !S.fitxa) render();
  if (S.dos && S.dos.estat !== "generant") { llegeixDos(); renderDos(); }
}
async function plantilla() {
  const info = await S.store.loadPlantillaInfo().catch(() => S.plantInfo) || null;
  S.plantInfo = info;
  if (!info) return null;
  const c = await idbGet("plantilla").catch(() => null);
  if (c && c.versio === info.versio) return c.bytes;
  const bytes = await S.store.loadPlantilla(info);
  idbSet("plantilla", { versio: info.versio, bytes }).catch(() => {});
  return bytes;
}
async function pujaPlantilla(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return toast("Això no és un PDF");
  let pagines = null;
  try { const { carregaEines } = await import("./dossier-pdf.js"); const { PDFLib } = await carregaEines(); pagines = (await PDFLib.PDFDocument.load(bytes)).getPageCount(); } catch (e) { console.warn(e); }
  if (pagines === null) return alert("No s'ha pogut comprovar el PDF. Torna-ho a provar amb connexió.");
  if (pagines !== 14) return alert(`Aquest PDF té ${pagines} pàgines. Ha de ser el dossier de patrocini v3, que en té 14 (uns 3,4 MB). No s'ha pujat.`);
  try {
    toast("Pujant el dossier…");
    const info = { versio: Date.now().toString(36), nom: file.name, pujat: new Date().toISOString(), per: S.user.name, pagines };
    S.plantInfo = await S.store.savePlantilla(bytes, info, (i, n) => toast(`Pujant el dossier… ${Math.round(i / n * 100)} %`));
    idbSet("plantilla", { versio: info.versio, bytes }).catch(() => {});
    toast("Dossier pujat ✓ Ja el pot fer servir tot l'equip");
    if (S.dos) renderDos(); else render();
  } catch (e) { console.error(e); toast("No s'ha pogut pujar: " + (e.code || e.message)); }
}

async function obreDos() {
  const i = byId(S.fitxa), sec = sectorDe(i.c);
  const nom = S.user.name;
  S.dos = {
    id: i.id, empresa: netejaNom(i.n), salutacio: salutacioDe(val(i, "pc")), nivell: nivellDe(i.g), sector: sec.k, extres: [...sec.extres],
    nomC: lsGet("dos_nomc") || NOMS_COMPLETS[nom] || nom, rol: lsGet("dos_rol") || CARRECS[nom] || CARREC_DEFECTE, tel: lsGet("dos_tel") || "",
    logo: null, orig: null, crop: null, pdf: null, url: null, estat: "", pas: "", error: "", apuntat: false
  };
  history.pushState({ fitxa: S.fitxa, dos: 1 }, "");
  renderDos();
  const l = await idbGet("logo:" + i.id).catch(() => null);
  if (l && S.dos && S.dos.id === i.id && !S.dos.logo) { llegeixDos(); S.dos.logo = { ...l, url: URL.createObjectURL(new Blob([l.bytes], { type: "image/png" })) }; renderDos(); }
  carregaInfoPlantilla(); // sempre: algú la pot haver pujat després d'obrir l'app
}
function tancaDos(back = true) {
  if (!S.dos) return;
  if (S.dos.url) URL.revokeObjectURL(S.dos.url);
  const id = S.dos.id, apuntat = S.dos.apuntat;
  S.dos = null; $("#sheet").classList.remove("on");
  if (back && history.state?.dos) { S.skipPop = true; history.back(); }
  if (apuntat && S.fitxa === id) obreFitxa(id, false);
}
function llegeixDos() {
  const d = S.dos, g = sel => $(sel)?.value;
  if (!d || !$("#dosNom")) return;
  d.empresa = g("#dosNom").trim(); d.salutacio = g("#dosSal").trim(); d.nivell = +g("#dosNivell"); d.sector = g("#dosSector");
  d.nomC = g("#dosNomC").trim(); d.rol = g("#dosRol").trim(); d.tel = g("#dosTel").trim();
}
function renderDos() {
  const d = S.dos; if (!d) return;
  const i = byId(d.id), sh = $("#sheet"), p = S.plantInfo;
  const niv = NIVELLS.find(n => n.n === d.nivell), recom = NIVELLS.find(n => n.n === nivellDe(i.g));
  const total = niv.preu + EXTRES.filter(e => d.extres.includes(e.k)).reduce((a, e) => a + e.preu, 0);
  const senseP = p === null;
  sh.innerHTML = `<div class="sh-fons" data-dos-tanca></div><div class="sh-panel dos">
    <div class="sh-cap"><h3>📄 Dossier per a ${esc(netejaNom(i.n))}</h3><button class="x" data-dos-tanca aria-label="Tancar">✕</button></div>
    ${senseP ? `<div class="avis-dades">Encara no s'ha pujat el PDF del dossier general.${S.user.admin ? "" : " Demana a en David que el pugi des de l'app (Més)."}</div>
      ${S.user.admin ? `<label class="btn fitxer-btn">📤 Pujar el PDF del dossier (v3)<input type="file" class="input-plantilla" accept="application/pdf,.pdf" hidden></label><p class="petit">Només cal fer-ho una vegada. Després el pot fer servir tot l'equip.</p>` : ""}` : ""}
    <p class="petit dos-intro">Surt en castellà, amb el nom i el logo de l'empresa a la portada, a la roba, a les vallas i a la lona, i una pàgina nova amb la proposta.</p>
    <label>Nom de l'empresa al dossier</label><input id="dosNom" value="${esc(d.empresa)}">
    <label>Paquet que li proposem</label>
    <select id="dosNivell">${NIVELLS.map(n => `<option value="${n.n}" ${n.n === d.nivell ? "selected" : ""}>${esc(n.nom)} · ${eurC(n.preu)}${n.max ? " (màx. 2)" : ""}</option>`).join("")}</select>
    <div class="petit">${i.g ? `Per a una empresa ${esc(i.g.toLowerCase())}, recomanem <b>${esc(recom.nom)}</b>.` : ""}</div>
    <label>Patrocinis a part <small>(opcional, se sumen al paquet)</small></label>
    <div class="quan">${EXTRES.map(e => `<button class="qchip ${d.extres.includes(e.k) ? "on" : ""}" data-dos-extra="${e.k}">${esc(e.nom.split(" · ")[0])} · ${eurC(e.preu)}</button>`).join("")}</div>
    <div class="dos-total">Total: <b>${eurC(total)}</b> per temporada</div>
    <label>Sector <small>(canvia el text «Per què encaixa» i les idees)</small></label>
    <select id="dosSector">${SECTORS.map(s => `<option value="${s.k}" ${s.k === d.sector ? "selected" : ""}>${esc(s.nom)}</option>`).join("")}</select>
    <label>Salutació <small>(nom de la persona de contacte, opcional)</small></label><input id="dosSal" value="${esc(d.salutacio)}" placeholder="Ex.: Marta">
    <label>Logo de l'empresa</label>
    ${dosLogoHtml()}
    <details class="dos-qui"><summary>Qui l'envia: <b>${esc(d.nomC)}</b> · ${esc(d.rol)}${d.tel ? " · " + esc(d.tel) : ""}</summary>
      <label>El teu nom</label><input id="dosNomC" value="${esc(d.nomC)}">
      <label>Càrrec <small>(surt al dossier, en castellà)</small></label><input id="dosRol" value="${esc(d.rol)}">
      <label>El teu telèfon <small>(opcional; si no, hi surt el del club)</small></label><input id="dosTel" inputmode="tel" value="${esc(d.tel)}" placeholder="613 040 168">
    </details>
    ${dosResultatHtml()}
  </div>`;
  sh.classList.add("on");
  if (d.crop) dibuixaCrop();
}
function dosLogoHtml() {
  const d = S.dos;
  if (d.crop) return `<div class="crop-box"><p class="petit">Arrossega el dit per marcar <b>només el logo</b>.</p><canvas id="dosCrop" class="crop"></canvas>
    <div class="dos-fila"><button class="btn" data-dos-retalla ${d.crop.sel ? "" : "disabled"}>✂️ Retallar</button><button class="btn sec" data-dos-cancela-crop>Cancel·lar</button></div></div>`;
  if (d.logo) return `<div class="logo-prev ${d.logo.fosc ? "fosc" : ""}"><img src="${d.logo.url}" alt="Logo"></div>
    ${d.orig ? `<p class="petit">Si a la imatge hi surt més coses que el logo, prem «Retallar».</p>` : ""}
    <label class="toggle"><input type="checkbox" id="dosFosc" ${d.logo.fosc ? "checked" : ""}> El logo és clar: posa'l sobre fons negre</label>
    <div class="dos-fila">${d.orig ? `<button class="btn sec" data-dos-obre-crop>✂️ Retallar</button>` : ""}<label class="btn sec fitxer-btn">Canviar<input type="file" id="dosLogo" accept="image/*" hidden></label><button class="btn sec" data-dos-treu-logo>Treure'l</button></div>`;
  const cands = d.cercant ? `<p class="petit">🔎 Buscant el logo…</p>` : d.cands ? (d.cands.length ? `<p class="petit">Toca el bo (comprova que sigui d'aquesta empresa):</p><div class="cands">${d.cands.map((c, k) => `<button class="cand" data-dos-cand="${k}"><img src="${c.url}" alt=""><span>${esc(c.font)} · ${esc(c.text)}</span></button>`).join("")}</div>` : `<p class="petit">No l'he trobat. Puja'n una imatge o una captura de la seva web.</p>`) : "";
  return `<div class="dos-fila"><button class="btn sec" data-dos-cerca>🔎 Buscar-lo</button><label class="btn sec fitxer-btn">📷 Pujar-lo<input type="file" id="dosLogo" accept="image/*" hidden></label></div>${cands}
    <p class="petit">Si no en poses, hi sortirà el nom de l'empresa.</p>`;
}
function dosResultatHtml() {
  const d = S.dos;
  if (d.estat === "generant") return `<button class="btn" disabled>Preparant el dossier…</button><p class="petit dos-pas">${esc(d.pas || "Un moment…")}<br>La primera vegada pot trigar fins a mig minut.</p>`;
  if (d.pdf) return `<div class="dos-ok"><b>✅ Dossier llest</b><span>${((d.pdf.length) / 1048576).toFixed(1).replace(".", ",")} MB · 15 pàgines</span></div>
    <button class="btn groc" data-dos-comparteix>📤 Enviar (WhatsApp, correu…)</button>
    <div class="dos-fila"><a class="btn sec" href="${d.url}" target="_blank" rel="noopener">👁 Veure'l</a><a class="btn sec" href="${d.url}" download="${esc(nomFitxer())}">⬇️ Descarregar</a></div>
    ${d.apuntat ? `<p class="petit">✓ Apuntat a l'historial. Et recordarem trucar d'aquí a una setmana.</p>` : `<button class="btn-link" data-dos-apunta>Ja l'he enviat per una altra via: apuntar-ho</button>`}
    <button class="btn-link" data-dos-refes>Canviar alguna cosa i tornar-lo a fer</button>`;
  return `${d.error ? `<div class="dos-error"><b>No s'ha pogut fer el dossier.</b><span>${esc(d.error)}</span></div>` : ""}<button class="btn" data-dos-genera>${d.error ? "Tornar-ho a provar" : "Generar el dossier"}</button>`;
}
const nomFitxer = () => `Dossier patrocinio TTJ Castelldefels - ${(S.dos.empresa || "empresa").replace(/[\\/:*?"<>|]+/g, "").slice(0, 60)}.pdf`;

// Logo: retallar, treure el fons blanc i detectar si és clar
async function obreLogo(file) {
  llegeixDos();
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = async () => { const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); S.dos.orig = cv; S.dos.crop = { src: cv, sel: null }; await desaLogo(null); };
  img.onerror = () => toast("No s'ha pogut obrir la imatge");
  img.src = url;
}
function dibuixaCrop() {
  const cv = $("#dosCrop"), c = S.dos.crop; if (!cv || !c) return;
  cv.width = c.src.width; cv.height = c.src.height;
  const x = cv.getContext("2d");
  const pinta = () => {
    x.clearRect(0, 0, cv.width, cv.height); x.drawImage(c.src, 0, 0);
    if (c.sel) { const s = c.sel; x.fillStyle = "rgba(20,10,30,.55)"; x.fillRect(0, 0, cv.width, s.y); x.fillRect(0, s.y + s.h, cv.width, cv.height - s.y - s.h); x.fillRect(0, s.y, s.x, s.h); x.fillRect(s.x + s.w, s.y, cv.width - s.x - s.w, s.h);
      x.strokeStyle = "#F5C518"; x.lineWidth = Math.max(2, cv.width / 220); x.strokeRect(s.x, s.y, s.w, s.h); }
  };
  pinta();
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: Math.max(0, Math.min(cv.width, (e.clientX - r.left) * cv.width / r.width)), y: Math.max(0, Math.min(cv.height, (e.clientY - r.top) * cv.height / r.height)) }; };
  let ini = null;
  cv.onpointerdown = e => { ini = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); };
  cv.onpointermove = e => { if (!ini) return; const p = pos(e); c.sel = { x: Math.min(ini.x, p.x), y: Math.min(ini.y, p.y), w: Math.abs(p.x - ini.x), h: Math.abs(p.y - ini.y) }; pinta(); };
  cv.onpointerup = () => { ini = null; if (c.sel && (c.sel.w < 8 || c.sel.h < 8)) c.sel = null; pinta(); const b = $("[data-dos-retalla]"); if (b) b.disabled = !c.sel; };
}
async function processaLogo(src, sel) {
  const sx = sel ? Math.round(sel.x) : 0, sy = sel ? Math.round(sel.y) : 0, sw = sel ? Math.round(sel.w) : src.width, sh = sel ? Math.round(sel.h) : src.height;
  const k = Math.min(1, 1000 / Math.max(sw, sh));
  let cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(sw * k)); cv.height = Math.max(1, Math.round(sh * k));
  let cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(src, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  const W = cv.width, H = cv.height, d = cx.getImageData(0, 0, W, H), p = d.data;
  const px = (x, y) => { const i = (y * W + x) * 4; return [p[i], p[i + 1], p[i + 2], p[i + 3]]; };
  const cs = [px(0, 0), px(W - 1, 0), px(0, H - 1), px(W - 1, H - 1)];
  let transp = cs.filter(c => c[3] < 20).length >= 2;
  const bg = [0, 1, 2].map(j => Math.round(cs.reduce((a, c) => a + c[j], 0) / 4));
  const lum = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const dist = i => Math.max(Math.abs(p[i] - bg[0]), Math.abs(p[i + 1] - bg[1]), Math.abs(p[i + 2] - bg[2]));
  if (!transp && lum(bg) > 225) { // fons blanc o quasi blanc → transparent
    for (let i = 0; i < p.length; i += 4) { const dd = dist(i); if (dd < 26) p[i + 3] = 0; else if (dd < 52) p[i + 3] = Math.min(p[i + 3], Math.round(255 * (dd - 26) / 26)); }
    transp = true;
  }
  let x0 = W, y0 = H, x1 = -1, y1 = -1, sl = 0, nl = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, fg = transp ? p[i + 3] > 24 : dist(i) > 40;
    if (fg) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (p[i + 3] > 128) { sl += lum([p[i], p[i + 1], p[i + 2]]); nl++; } }
  }
  cx.putImageData(d, 0, 0);
  const fosc = transp ? (nl ? sl / nl > 205 : false) : lum(bg) < 90;
  if (x1 >= x0 && y1 >= y0 && (x1 - x0 < W - 2 || y1 - y0 < H - 2)) {
    const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
    const c2 = document.createElement("canvas"); c2.width = x1 - x0 + 1; c2.height = y1 - y0 + 1;
    c2.getContext("2d").drawImage(cv, x0, y0, c2.width, c2.height, 0, 0, c2.width, c2.height); cv = c2;
  }
  const blob = await new Promise(ok => cv.toBlob(ok, "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), fosc };
}
async function desaLogo(sel) {
  const d = S.dos, c = d.crop; if (!c) return;
  llegeixDos();
  try {
    const l = await processaLogo(c.src, sel);
    if (d.logo?.url) URL.revokeObjectURL(d.logo.url);
    d.logo = { ...l, url: URL.createObjectURL(new Blob([l.bytes], { type: "image/png" })) }; d.crop = null; d.pdf = null;
    idbSet("logo:" + d.id, { bytes: l.bytes, fosc: l.fosc }).catch(() => {});
    renderDos();
  } catch (e) { console.error(e); toast("No s'ha pogut preparar el logo"); }
}
async function generaDos() {
  llegeixDos();
  const d = S.dos; if (!d.empresa) return toast("Falta el nom de l'empresa");
  lsSet("dos_nomc", d.nomC); lsSet("dos_rol", d.rol); lsSet("dos_tel", d.tel || null);
  d.estat = "generant"; d.error = ""; d.pas = "Preparant les eines i el dossier general…"; renderDos();
  const pas = t => { if (S.dos === d) { d.pas = t; const e = $(".dos-pas"); if (e) e.firstChild.textContent = t; } };
  try {
    const mod = await import("./dossier-pdf.js");
    const [eines, tpl] = await Promise.all([mod.carregaEines(), plantilla()]);
    if (!tpl) throw new Error("Encara no s'ha pujat el PDF del dossier general (Més → Dossier de patrocini).");
    pas("Posant-hi el nom, el logo i la proposta…");
    await new Promise(r => setTimeout(r, 30));
    const bytes = await mod.generaDossier(eines, tpl, eines.fonts, {
      empresa: d.empresa, salutacio: d.salutacio, nivell: d.nivell, sector: d.sector, extres: d.extres,
      logo: d.logo ? { bytes: d.logo.bytes, fosc: d.logo.fosc } : null,
      remitent: { nom: S.user.name, nomComplet: d.nomC, rol: d.rol, tel: d.tel }, data: new Date()
    });
    if (S.dos !== d) return;
    if (d.url) URL.revokeObjectURL(d.url);
    d.pdf = bytes; d.url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })); d.estat = "";
    renderDos();
    setTimeout(() => $("[data-dos-comparteix]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  } catch (e) {
    console.error(e); d.estat = "";
    d.error = e.code === "unavailable" ? "No hi ha connexió. Torna-ho a provar amb cobertura." : String(e.code || e.message || e);
    renderDos(); setTimeout(() => $(".dos-error")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }
}
async function comparteixDos() {
  const d = S.dos, f = new File([d.pdf], nomFitxer(), { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: nomFitxer().replace(/\.pdf$/, ""), text: textCompartir(byId(d.id), "dossier", "es", { nom: d.salutacio }) }); await apuntaDos(); }
    catch (e) { if (e.name !== "AbortError") { console.error(e); toast("No s'ha pogut compartir. Prova «Descarregar»."); } }
  } else {
    const a = document.createElement("a"); a.href = d.url; a.download = nomFitxer(); a.click();
    toast("Descarregat. Quan l'enviïs, prem «Ja l'he enviat».");
  }
}
async function apuntaDos() {
  const d = S.dos; if (!d || d.apuntat) return;
  const id = d.id, abans = segOf(id), niv = NIVELLS.find(n => n.n === d.nivell), ex = EXTRES.filter(e => d.extres.includes(e.k));
  const total = niv.preu + ex.reduce((a, e) => a + e.preu, 0);
  const seg = { ultimContacte: new Date().toISOString(), properPas: "Trucar per comentar el dossier", properPasData: sumaDies(7), import: total };
  if (!abans.responsable) seg.responsable = S.user.name;
  const nou = (abans.estat || "Per contactar") === "Per contactar" ? "Email enviat" : "";
  if (nou) seg.estat = nou;
  const nota = `📄 Dossier enviat · ${niv.nom} (${eurC(niv.preu)})${ex.length ? " + " + ex.map(e => e.nom.split(" · ")[0]).join(", ") : ""}`;
  try { await guarda(id, seg, nota, nou, "proposta"); d.apuntat = true; toast(`Apuntat ✓ Te'l recordarem ${fmtDia(seg.properPasData)}`); renderDos(); }
  catch (e) { toast("No s'ha pogut apuntar: " + (e.code || e.message)); }
}
function clicDos(t) {
  const d = t.dataset;
  if (t.hasAttribute("data-dos")) { obreDos(); return true; }
  if (!S.dos) return false;
  if (t.hasAttribute("data-dos-tanca")) { tancaDos(); return true; }
  if (d.dosExtra) { llegeixDos(); const x = S.dos.extres; S.dos.extres = x.includes(d.dosExtra) ? x.filter(k => k !== d.dosExtra) : [...x, d.dosExtra]; S.dos.pdf = null; renderDos(); return true; }
  if (t.hasAttribute("data-dos-retalla")) { desaLogo(S.dos.crop?.sel); return true; }
  if (t.hasAttribute("data-dos-tota")) { desaLogo(null); return true; }
  if (t.hasAttribute("data-dos-cancela-crop")) { S.dos.crop = null; renderDos(); return true; }
  if (t.hasAttribute("data-dos-obre-crop")) { llegeixDos(); S.dos.crop = { src: S.dos.orig, sel: null }; renderDos(); setTimeout(() => $("#dosCrop")?.scrollIntoView({ block: "center" }), 50); return true; }
  if (t.hasAttribute("data-dos-treu-logo")) { llegeixDos(); S.dos.logo = null; S.dos.pdf = null; idbSet("logo:" + S.dos.id, null).catch(() => {}); renderDos(); return true; }
  if (t.hasAttribute("data-dos-genera")) { generaDos(); return true; }
  if (t.hasAttribute("data-dos-cerca")) { cercaLogoDos(); return true; }
  if (d.dosCand !== undefined) { const c = S.dos.cands?.[+d.dosCand]; if (c) { S.dos.cands = null; obreLogo(c.b); } return true; }
  if (t.hasAttribute("data-dos-comparteix")) { comparteixDos(); return true; }
  if (t.hasAttribute("data-dos-apunta")) { apuntaDos(); return true; }
  if (t.hasAttribute("data-dos-refes")) { S.dos.pdf = null; renderDos(); return true; }
  return false;
}
function canviDos(e) {
  const t = e.target;
  if (t.classList.contains("input-plantilla") && t.files[0]) { pujaPlantilla(t.files[0]); return true; }
  if (!S.dos) return false;
  if (t.id === "dosLogo" && t.files[0]) { obreLogo(t.files[0]); return true; }
  if (t.id === "dosFosc") { S.dos.logo.fosc = t.checked; S.dos.pdf = null; idbSet("logo:" + S.dos.id, { bytes: S.dos.logo.bytes, fosc: t.checked }).catch(() => {}); llegeixDos(); renderDos(); return true; }
  if (t.id === "dosSector") { llegeixDos(); S.dos.extres = [...(SECTORS.find(s => s.k === t.value)?.extres || [])]; S.dos.pdf = null; renderDos(); return true; }
  if (t.id === "dosNivell") { llegeixDos(); S.dos.pdf = null; renderDos(); return true; }
  if (["dosNom", "dosSal", "dosNomC", "dosRol", "dosTel"].includes(t.id)) { llegeixDos(); if (S.dos.pdf) { S.dos.pdf = null; renderDos(); } return true; }
  return false;
}

// ───────────── Escriure: plantilles de correu i WhatsApp ─────────────
const NOM_PROG = { auto: "Segons el col·lectiu", parkinson: "Parkinson i Ictus", dones: "Grup de Dones", veterans: "Grup Veterans (gent gran)", neuro: "Neurodesenvolupament", tots: "Tots els grups" };
function ctxDe(i, nom, progs, lang) {
  return { nom, entitat: netejaNom(i.n), remitent: nomRemitent(), usuari: S.user.name, tel: telRemitent(),
    rolSigna: (lang === "es" ? lsGet("dos_rol") : lsGet("prop_rol")) || undefined,
    sector: i.t === "E" ? sectorDe(i.c) : null, progs: progs || (i.t === "N" ? programesDe(i.c) : []) };
}
const textCompartir = (i, k, lang, o = {}) => textPlantilla({ t: i.t, k, lang, ctx: ctxDe(i, o.nom ?? salutacioDe(val(i, "pc")), o.progs, lang) }).cos;
function plantillaDefecte(i) {
  const e = estatOf(i.id);
  return e === "Per contactar" ? "primer" : e === "Reunió" ? "gracies" : e === "Interessat" ? (i.t === "E" ? "dossier" : "proposta") : "seguiment";
}
function destins(i, canal) { return canal === "wa" ? telLinks(val(i, "tel")).filter(x => x.mobil).map(m => [m.wa, m.tel]) : mails(val(i, "mail")).map(m => [m, m]); }
function obreEsc(canal) {
  const i = byId(S.fitxa);
  S.esc = { id: i.id, canal, k: plantillaDefecte(i), lang: IDIOMA_DEFECTE[i.t], prog: "auto", nom: salutacioDe(val(i, "pc")), a: destins(i, canal)[0]?.[0] || "", obert: false, apuntat: false, editat: false };
  generaEsc(); history.pushState({ fitxa: S.fitxa, esc: 1 }, ""); renderEsc();
}
const progsEsc = i => S.esc.prog === "auto" ? programesDe(i.c) : S.esc.prog === "tots" ? Object.keys(PROGRAMES) : [S.esc.prog];
function generaEsc() {
  const e = S.esc, i = byId(e.id);
  const r = textPlantilla({ t: i.t, k: e.k, lang: e.lang, ctx: ctxDe(i, e.nom, i.t === "N" ? progsEsc(i) : [], e.lang) });
  e.assumpte = r.assumpte; e.cos = e.canal === "wa" ? r.wa : r.cos; e.editat = false;
}
function hrefEsc() {
  const e = S.esc;
  if (e.canal === "wa") return "https://wa.me/" + (e.a || "") + "?text=" + encodeURIComponent(e.cos);
  return "mailto:" + (e.a || "") + "?subject=" + encodeURIComponent(e.assumpte) + "&body=" + encodeURIComponent(e.cos);
}
function renderEsc() {
  const e = S.esc; if (!e) return;
  const i = byId(e.id), sh = $("#sheet"), opts = destins(i, e.canal);
  const teMail = destins(i, "correu").length, teWa = destins(i, "wa").length;
  sh.innerHTML = `<div class="sh-fons" data-esc-tanca></div><div class="sh-panel dos">
    <div class="sh-cap"><h3>${e.canal === "wa" ? "💬 WhatsApp" : "✉️ Correu"} a ${esc(netejaNom(i.n))}</h3><button class="x" data-esc-tanca aria-label="Tancar">✕</button></div>
    ${teMail && teWa ? `<div class="seg">${["correu", "wa"].map(c => `<button data-esc-canal="${c}" class="${e.canal === c ? "on" : ""}">${c === "wa" ? "💬 WhatsApp" : "✉️ Correu"}</button>`).join("")}</div>` : ""}
    <label>Què vols enviar?</label>
    <div class="quan">${PLANTILLES[i.t].map(([k, n]) => `<button class="qchip ${e.k === k ? "on" : ""}" data-esc-k="${k}">${esc(n)}</button>`).join("")}</div>
    <label>Idioma</label>
    <div class="quan"><button class="qchip ${e.lang === "ca" ? "on" : ""}" data-esc-lang="ca">Català</button><button class="qchip ${e.lang === "es" ? "on" : ""}" data-esc-lang="es">Castellano</button></div>
    ${i.t === "N" ? `<label>Grup que els proposem</label><select id="escProg">${Object.entries(NOM_PROG).map(([k, n]) => `<option value="${k}" ${e.prog === k ? "selected" : ""}>${esc(k === "auto" ? `${n}: ${programesDe(i.c).length > 2 ? "tots" : programesDe(i.c).map(p => PROGRAMES[p].nom).join(", ")}` : n)}</option>`).join("")}</select>` : ""}
    ${opts.length > 1 ? `<label>Per a</label><select id="escA">${opts.map(([v, l]) => `<option value="${esc(v)}" ${e.a === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>` : opts.length ? `<p class="petit">Per a: <b>${esc(opts[0][1])}</b></p>` : ""}
    <label>Salutació <small>(nom de la persona; opcional)</small></label><input id="escNom" value="${esc(e.nom)}" placeholder="Ex.: Marta">
    ${e.canal === "correu" ? `<label>Assumpte</label><input id="escAss" value="${esc(e.assumpte)}">` : ""}
    <label>Missatge <small>(el pots retocar)</small></label><textarea id="escCos" rows="12">${esc(e.cos)}</textarea>
    <a class="btn groc" id="escObre" href="${esc(hrefEsc())}" ${e.canal === "wa" ? `target="_blank" rel="noopener"` : ""} data-esc-obre>${e.canal === "wa" ? "💬 Obrir WhatsApp" : "✉️ Obrir el correu"}</a>
    <button class="btn sec" data-esc-copia>Copiar el text</button>
    ${e.apuntat ? `<p class="petit">✓ Apuntat a l'historial.</p>` : e.obert ? `<div class="dos-ok"><b>L'has enviat?</b><button class="btn petit-btn" data-esc-apunta>Sí, apunta-ho</button></div>` : `<button class="btn-link" data-esc-apunta>Ja l'he enviat: apuntar-ho</button>`}
  </div>`;
  sh.classList.add("on");
}
const refrescaHref = () => { const a = $("#escObre"); if (a) a.href = hrefEsc(); };
function inputEsc(ev) {
  const e = S.esc, t = ev.target; if (!e) return false;
  if (t.id === "escCos") { e.cos = t.value; e.editat = true; refrescaHref(); return true; }
  if (t.id === "escAss") { e.assumpte = t.value; refrescaHref(); return true; }
  if (t.id === "escNom") { e.nom = t.value; if (!e.editat) { generaEsc(); $("#escCos").value = e.cos; if ($("#escAss")) $("#escAss").value = e.assumpte; } refrescaHref(); return true; }
  return false;
}
function canviEsc(ev) {
  const e = S.esc, t = ev.target; if (!e) return false;
  if (t.id === "escProg") { e.prog = t.value; generaEsc(); renderEsc(); return true; }
  if (t.id === "escA") { e.a = t.value; refrescaHref(); return true; }
  return ["escCos", "escAss", "escNom"].includes(t.id);
}
function clicEsc(t) {
  const d = t.dataset;
  if (d.escriu) { obreEsc(d.escriu); return true; }
  if (!S.esc) return false;
  const e = S.esc, i = byId(e.id);
  if (t.hasAttribute("data-esc-tanca")) { tancaEsc(); return true; }
  if (d.escCanal) { e.canal = d.escCanal; e.a = destins(i, e.canal)[0]?.[0] || ""; generaEsc(); renderEsc(); return true; }
  if (d.escK) { e.k = d.escK; generaEsc(); renderEsc(); return true; }
  if (d.escLang) { e.lang = d.escLang; generaEsc(); renderEsc(); return true; }
  if (t.hasAttribute("data-esc-copia")) { navigator.clipboard?.writeText((e.canal === "correu" ? e.assumpte + "\n\n" : "") + e.cos).then(() => toast("Text copiat ✓"), () => toast("No s'ha pogut copiar")); return true; }
  if (t.hasAttribute("data-esc-obre")) { e.obert = true; setTimeout(() => { if (S.esc === e) renderEsc(); }, 900); return true; }
  if (t.hasAttribute("data-esc-apunta")) { apuntaEsc(); return true; }
  return false;
}
async function apuntaEsc() {
  const e = S.esc, i = byId(e.id), abans = segOf(i.id);
  const nomP = PLANTILLES[i.t].find(x => x[0] === e.k)?.[1] || "";
  const seg = { ultimContacte: new Date().toISOString() };
  if (!abans.responsable) seg.responsable = S.user.name;
  const nou = estatOf(i.id) === "Per contactar" ? "Email enviat" : "";
  if (nou) seg.estat = nou;
  if (e.k === "gracies") { seg.properPas = i.t === "E" ? "Enviar el dossier" : "Enviar la proposta"; seg.properPasData = sumaDies(3); }
  else { seg.properPas = "Trucar per saber si l'han rebut"; seg.properPasData = sumaDies(e.k === "seguiment" ? 5 : 7); }
  const nota = `${e.canal === "wa" ? "💬 WhatsApp" : "✉️ Correu"} · ${nomP}${e.canal === "correu" && e.a ? " · " + e.a : ""}`;
  try { await guarda(i.id, seg, nota, nou, "correu"); e.apuntat = true; toast(`Apuntat ✓ Te'l recordarem ${fmtDia(seg.properPasData)}`); renderEsc(); }
  catch (err) { toast("No s'ha pogut apuntar: " + (err.code || err.message)); }
}
function tancaEsc(back = true) {
  if (!S.esc) return;
  const id = S.esc.id, ap = S.esc.apuntat;
  S.esc = null; $("#sheet").classList.remove("on");
  if (back && history.state?.esc) { S.skipPop = true; history.back(); }
  if (ap && S.fitxa === id) obreFitxa(id, false);
}

// ───────────── Proposta en PDF per a entitats i escoles ─────────────
function obreProp() {
  const i = byId(S.fitxa);
  S.prop = { id: i.id, t: i.t, entitat: netejaNom(i.n), salutacio: salutacioDe(val(i, "pc")), progs: i.t === "N" ? programesDe(i.c) : [],
    nomC: nomRemitent(), rol: lsGet("prop_rol") || CARREC_SIGNA.ca[S.user.name] || "Equip del club", tel: telRemitent(), pdf: null, url: null, estat: "", error: "", apuntat: false };
  history.pushState({ fitxa: S.fitxa, prop: 1 }, ""); renderProp();
}
function llegeixProp() {
  const p = S.prop, g = s => $(s)?.value ?? "";
  if (!p || !$("#propNom")) return;
  p.entitat = g("#propNom").trim(); p.salutacio = g("#propSal").trim(); p.nomC = g("#propNomC").trim(); p.rol = g("#propRol").trim(); p.tel = g("#propTel").trim();
}
function renderProp() {
  const p = S.prop; if (!p) return;
  const i = byId(p.id), sh = $("#sheet");
  sh.innerHTML = `<div class="sh-fons" data-prop-tanca></div><div class="sh-panel dos">
    <div class="sh-cap"><h3>📄 Proposta per a ${esc(netejaNom(i.n))}</h3><button class="x" data-prop-tanca aria-label="Tancar">✕</button></div>
    <p class="petit dos-intro">${p.t === "S" ? "«Escoles a taula!»: el taller dins l'horari d'Educació Física i la jornada final amb les famílies. En català." : "Qui som, els grups que li proposem (horari, lloc i preu) i com podem col·laborar. En català."}</p>
    <label>Nom ${p.t === "S" ? "de l'escola" : "de l'entitat"} a la proposta</label><input id="propNom" value="${esc(p.entitat)}">
    ${p.t === "N" ? `<label>Grups que li proposem</label><div class="quan">${Object.entries(PROGRAMES).map(([k, g]) => `<button class="qchip ${p.progs.includes(k) ? "on" : ""}" data-prop-prog="${k}">${esc(g.nom)}${g.estat === "obert" ? " · obert" : ""}</button>`).join("")}</div><p class="petit">Els altres grups surten en una llista curta al final.</p>` : ""}
    <label>Salutació <small>(opcional)</small></label><input id="propSal" value="${esc(p.salutacio)}" placeholder="Ex.: Marta">
    <details class="dos-qui"><summary>Qui l'envia: <b>${esc(p.nomC)}</b> · ${esc(p.rol)}${p.tel ? " · " + esc(p.tel) : ""}</summary>
      <label>El teu nom</label><input id="propNomC" value="${esc(p.nomC)}">
      <label>Càrrec <small>(en català)</small></label><input id="propRol" value="${esc(p.rol)}">
      <label>El teu telèfon <small>(opcional; si no, hi surt el del club)</small></label><input id="propTel" inputmode="tel" value="${esc(p.tel)}" placeholder="${CLUB.tel}">
    </details>
    ${propResultatHtml()}
  </div>`;
  sh.classList.add("on");
}
function propResultatHtml() {
  const p = S.prop;
  if (p.estat === "generant") return `<button class="btn" disabled>Preparant la proposta…</button><p class="petit">La primera vegada pot trigar uns segons.</p>`;
  if (p.pdf) return `<div class="dos-ok"><b>✅ Proposta llesta</b><span>${Math.round(p.pdf.length / 1024)} KB · PDF</span></div>
    <button class="btn groc" data-prop-comparteix>📤 Enviar (WhatsApp, correu…)</button>
    <div class="dos-fila"><a class="btn sec" href="${p.url}" target="_blank" rel="noopener">👁 Veure-la</a><a class="btn sec" href="${p.url}" download="${esc(nomFitxerProp())}">⬇️ Descarregar</a></div>
    ${p.apuntat ? `<p class="petit">✓ Apuntat a l'historial. Et recordarem trucar d'aquí a una setmana.</p>` : `<button class="btn-link" data-prop-apunta>Ja l'he enviat per una altra via: apuntar-ho</button>`}
    <button class="btn-link" data-prop-refes>Canviar alguna cosa i tornar-la a fer</button>`;
  return `${p.error ? `<div class="dos-error"><b>No s'ha pogut fer la proposta.</b><span>${esc(p.error)}</span></div>` : ""}<button class="btn" data-prop-genera>${p.error ? "Tornar-ho a provar" : "Generar la proposta"}</button>`;
}
const nomFitxerProp = () => `${S.prop.t === "S" ? "Escoles a taula" : "Proposta TTJ Castelldefels"} - ${(S.prop.entitat || "").replace(/[\\/:*?"<>|]+/g, "").slice(0, 60)}.pdf`;
let escutBytes = null;
async function generaProp() {
  llegeixProp();
  const p = S.prop; if (!p.entitat) return toast("Falta el nom");
  if (p.t === "N" && !p.progs.length) return toast("Tria almenys un grup");
  lsSet("prop_rol", p.rol); lsSet("dos_nomc", p.nomC); lsSet("dos_tel", p.tel || null);
  p.estat = "generant"; p.error = ""; renderProp();
  try {
    const [dp, pp] = await Promise.all([import("./dossier-pdf.js"), import("./proposta-pdf.js")]);
    const eines = await dp.carregaEines();
    escutBytes ||= new Uint8Array(await (await fetch("img/escut.png")).arrayBuffer());
    const bytes = await pp.generaProposta(eines, { tipus: p.t, entitat: p.entitat, salutacio: p.salutacio, progs: p.progs, escut: escutBytes, remitent: { nomC: p.nomC, rol: p.rol, tel: p.tel }, data: new Date() });
    if (S.prop !== p) return;
    if (p.url) URL.revokeObjectURL(p.url);
    p.pdf = bytes; p.url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })); p.estat = "";
    renderProp(); setTimeout(() => $("[data-prop-comparteix]")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  } catch (e) { console.error(e); p.estat = ""; p.error = e.code === "unavailable" ? "No hi ha connexió. Torna-ho a provar amb cobertura." : String(e.code || e.message || e); renderProp(); }
}
async function comparteixProp() {
  const p = S.prop, f = new File([p.pdf], nomFitxerProp(), { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: nomFitxerProp().replace(/\.pdf$/, ""), text: textCompartir(byId(p.id), "proposta", "ca", { nom: p.salutacio, progs: p.progs }) }); await apuntaProp(); }
    catch (e) { if (e.name !== "AbortError") { console.error(e); toast("No s'ha pogut compartir. Prova «Descarregar»."); } }
  } else { const a = document.createElement("a"); a.href = p.url; a.download = nomFitxerProp(); a.click(); toast("Descarregada. Quan l'enviïs, prem «Ja l'he enviat»."); }
}
async function apuntaProp() {
  const p = S.prop; if (!p || p.apuntat) return;
  const abans = segOf(p.id), seg = { ultimContacte: new Date().toISOString(), properPas: "Trucar per comentar la proposta", properPasData: sumaDies(7) };
  if (!abans.responsable) seg.responsable = S.user.name;
  const nou = (abans.estat || "Per contactar") === "Per contactar" ? "Email enviat" : "";
  if (nou) seg.estat = nou;
  const nota = `📄 Proposta enviada · ${p.t === "S" ? "Escoles a taula!" : p.progs.map(k => PROGRAMES[k].nom).join(", ")}`;
  try { await guarda(p.id, seg, nota, nou, "proposta"); p.apuntat = true; toast(`Apuntat ✓ Te'l recordarem ${fmtDia(seg.properPasData)}`); renderProp(); }
  catch (e) { toast("No s'ha pogut apuntar: " + (e.code || e.message)); }
}
function tancaProp(back = true) {
  if (!S.prop) return;
  if (S.prop.url) URL.revokeObjectURL(S.prop.url);
  const id = S.prop.id, ap = S.prop.apuntat;
  S.prop = null; $("#sheet").classList.remove("on");
  if (back && history.state?.prop) { S.skipPop = true; history.back(); }
  if (ap && S.fitxa === id) obreFitxa(id, false);
}
function clicProp(t) {
  const d = t.dataset;
  if (t.hasAttribute("data-prop")) { obreProp(); return true; }
  if (!S.prop) return false;
  if (t.hasAttribute("data-prop-tanca")) { tancaProp(); return true; }
  if (d.propProg) { llegeixProp(); const x = S.prop.progs; S.prop.progs = x.includes(d.propProg) ? x.filter(k => k !== d.propProg) : [...x, d.propProg].sort((a, b) => Object.keys(PROGRAMES).indexOf(a) - Object.keys(PROGRAMES).indexOf(b)); S.prop.pdf = null; renderProp(); return true; }
  if (t.hasAttribute("data-prop-genera")) { generaProp(); return true; }
  if (t.hasAttribute("data-prop-comparteix")) { comparteixProp(); return true; }
  if (t.hasAttribute("data-prop-apunta")) { apuntaProp(); return true; }
  if (t.hasAttribute("data-prop-refes")) { llegeixProp(); S.prop.pdf = null; renderProp(); return true; }
  return false;
}
function canviProp(e) {
  if (!S.prop || !["propNom", "propSal", "propNomC", "propRol", "propTel"].includes(e.target.id)) return false;
  llegeixProp(); if (S.prop.pdf) { S.prop.pdf = null; renderProp(); }
  return true;
}

// ───────────── Logo automàtic per al dossier ─────────────
async function cercaLogoDos() {
  llegeixDos();
  const d = S.dos, i = byId(d.id);
  d.cercant = true; d.cands = null; renderDos();
  try { const { cercaLogos } = await import("./logos.js"); const c = await cercaLogos(d.empresa || netejaNom(i.n), i.web); if (S.dos === d) d.cands = c; }
  catch (e) { console.error(e); if (S.dos === d) d.cands = []; }
  if (S.dos === d) { d.cercant = false; renderDos(); }
}

// ───────────── Reunions al calendari ─────────────
function horesReunio(r) {
  const [Y, Mo, D] = r.data.split("-").map(Number);
  if (!r.hora) { const fi = new Date(Y, Mo - 1, D + 1); return { totDia: true, ini: r.data.replace(/-/g, ""), fi: isoLocal(fi).replace(/-/g, "") }; }
  const [h, m] = r.hora.split(":").map(Number), a = new Date(Y, Mo - 1, D, h, m), b = new Date(Y, Mo - 1, D, h + 1, m);
  const f = d => `${isoLocal(d).replace(/-/g, "")}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  return { totDia: false, ini: f(a), fi: f(b) };
}
const llocReunio = (i, r) => r.lloc || [i.a, i.p].filter(Boolean).join(", ");
const detallsReunio = i => [`Captació TTJ · ${TIPUS[i.t].un}`, val(i, "pc") && "Contacte: " + val(i, "pc"), val(i, "tel") && "Telèfon: " + val(i, "tel"), "https://captacio-ttj.netlify.app"].filter(Boolean).join("\n");
function gcalUrl(i, r) {
  const h = horesReunio(r), u = new URL("https://calendar.google.com/calendar/render");
  u.searchParams.set("action", "TEMPLATE"); u.searchParams.set("text", `Reunió · ${netejaNom(i.n)} (TTJ)`);
  u.searchParams.set("dates", `${h.ini}/${h.fi}`); u.searchParams.set("ctz", "Europe/Madrid");
  u.searchParams.set("details", detallsReunio(i)); u.searchParams.set("location", llocReunio(i, r));
  return u.toString();
}
function descarregaIcs(i) {
  const r = segOf(i.id).reunio; if (!r) return;
  const h = horesReunio(r), e = s => String(s).replace(/[\\,;]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TTJ Castelldefels//Captacio//CA", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${i.id}-${h.ini}@captacio-ttj`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    h.totDia ? `DTSTART;VALUE=DATE:${h.ini}` : `DTSTART;TZID=Europe/Madrid:${h.ini}`, h.totDia ? `DTEND;VALUE=DATE:${h.fi}` : `DTEND;TZID=Europe/Madrid:${h.fi}`,
    `SUMMARY:${e("Reunió · " + netejaNom(i.n) + " (TTJ)")}`, `LOCATION:${e(llocReunio(i, r))}`, `DESCRIPTION:${e(detallsReunio(i))}`,
    "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:Reunió", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  a.download = `Reunio ${netejaNom(i.n).replace(/[\\/:*?"<>|]+/g, "").slice(0, 40)}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}

// ───────────── Diners en joc i objectius setmanals ─────────────
async function canviaImport() {
  const id = S.fitxa, ara = segOf(id).import || "";
  const v = prompt("Import de la proposta, en euros per temporada (buit per treure'l):", ara);
  if (v === null) return;
  const n = Math.round(+String(v).replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", ".")) || 0;
  try { await guarda(id, { import: n }, n ? `💶 Proposta: ${eurN(n)}` : "Ha tret l'import de la proposta", "", "nota"); toast("Desat ✓"); obreFitxa(id, false); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
const OBJ_DEF = { accions: 15, reunions: 1, propostes: 2 };
const ACCIONS_COMPTEN = ["trucada", "correu", "reunio", "interes", "collab", "no", "proposta"];
function cardSetmana() {
  const ob = { ...OBJ_DEF, ...(S.objectius || {}) };
  const per = S.noms.map(n => { const a = S.setmana.filter(x => x.qui === n).map(tipusAct);
    return { n, accions: a.filter(t => ACCIONS_COMPTEN.includes(t)).length, reunions: a.filter(t => t === "reunio").length, propostes: a.filter(t => t === "proposta").length }; })
    .sort((a, b) => b.accions - a.accions || a.n.localeCompare(b.n, "ca"));
  const barra = (v, o) => `<div class="prog"><i class="${o && v >= o ? "ok" : ""}" style="width:${o ? Math.min(100, v / o * 100) : 0}%"></i></div>`;
  return `<div class="card"><div class="card-cap"><h3>Aquesta setmana</h3>${S.user.admin ? `<button class="btn-link" data-edita-obj>${S.editaObj ? "Tancar" : "Canviar objectius"}</button>` : ""}</div>
    ${S.editaObj ? `<div class="obj-edita"><label>Accions<input id="obA" type="number" min="0" inputmode="numeric" value="${ob.accions}"></label><label>Reunions<input id="obR" type="number" min="0" inputmode="numeric" value="${ob.reunions}"></label><label>Propostes<input id="obP" type="number" min="0" inputmode="numeric" value="${ob.propostes}"></label><button class="btn petit-btn" data-desa-obj>Desar</button></div>` : ""}
    <p class="petit">Objectiu per persona i setmana: ${ob.accions} accions (trucades, correus, reunions…), ${ob.reunions} ${ob.reunions === 1 ? "reunió" : "reunions"} i ${ob.propostes} ${ob.propostes === 1 ? "proposta o dossier" : "propostes o dossiers"}. Compta des de dilluns.</p>
    <div class="setmana">${per.map(p => `<div class="sm-fila"><b>${esc(p.n)}${p.n === S.user.name ? " (tu)" : ""}</b>
      <div class="sm-dada"><span>Accions <b>${p.accions}</b>/${ob.accions}</span>${barra(p.accions, ob.accions)}</div>
      <div class="sm-dada"><span>Reunions <b>${p.reunions}</b>/${ob.reunions}</span>${barra(p.reunions, ob.reunions)}</div>
      <div class="sm-dada"><span>Propostes <b>${p.propostes}</b>/${ob.propostes}</span>${barra(p.propostes, ob.propostes)}</div></div>`).join("")}</div></div>`;
}
async function desaObjectius() {
  const n = s => Math.max(0, Math.round(+$(s).value || 0));
  const o = { accions: n("#obA"), reunions: n("#obR"), propostes: n("#obP"), per: S.user.name, quan: new Date().toISOString() };
  try { await S.store.saveObjectius(o); S.objectius = o; S.editaObj = false; toast("Objectius desats ✓"); render(); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
function cardDiners() {
  const grups = [["Proposat", ["Per contactar", "Email enviat", "Trucat"]], ["Negociant", ["Reunió", "Interessat"]], ["Tancat", ["Col·labora"]]];
  const vals = grups.map(([nom, es]) => { const xs = all().filter(i => +segOf(i.id).import > 0 && es.includes(estatOf(i.id))); return { nom, n: xs.length, eur: xs.reduce((a, i) => a + (+segOf(i.id).import || 0), 0) }; });
  const cart = (S.cartera || []).filter(x => x.actiu !== false), cEur = cart.reduce((a, x) => a + (+x.import || 0), 0);
  return `<div class="card"><h3>Diners en joc</h3><div class="kpis">${vals.map(v => `<div class="kpi"><b>${eurN(v.eur)}</b><span>${esc(v.nom)}</span><small>${v.n} ${v.n === 1 ? "empresa" : "empreses"}</small></div>`).join("")}</div>
    <p class="petit">Sponsors actuals: <b>${eurN(cEur)}</b> per temporada (${cart.length}). L'import de cada proposta es posa sol en enviar el dossier i es pot canviar a la fitxa.</p></div>`;
}

// ───────────── Cartera de sponsors actuals ─────────────
function spRenovar() {
  return (S.cartera || []).filter(x => x.actiu !== false && x.renovacio && diesFins(x.renovacio) <= 45 && (x.responsable === S.user.name || (!x.responsable && S.user.admin)))
    .sort((a, b) => a.renovacio.localeCompare(b.renovacio));
}
function spFila(x) {
  const c = x.contra || [], fetes = c.filter(k => k.fet).length, dies = x.renovacio ? diesFins(x.renovacio) : null;
  const ren = dies === null ? "" : dies < 0 ? `<span class="dbadge tard">Renovació passada</span>` : dies <= 45 ? `<span class="dbadge hui">Renova ${esc(fmtDia(x.renovacio))}</span>` : `<span class="dbadge">Renova ${esc(fmtData(x.renovacio))}</span>`;
  return `<button class="fila" data-sp="${esc(x.id)}">
    <div class="f-top"><span class="f-nom">${esc(x.nom)}</span>${ren}</div>
    <div class="f-sub">${esc([x.tipus, x.import ? eurN(x.import) + " per temporada" : "", x.especie, x.nivell].filter(Boolean).join(" · ") || "Falten les dades")}</div>
    <div class="f-seg">${x.responsable ? `<span class="resp">👤 ${x.responsable === S.user.name ? "Tu" : esc(x.responsable)}</span>` : `<span class="lliure">Sense responsable</span>`}${c.length ? `<span class="pp">✓ ${fetes}/${c.length} fet</span>` : ""}</div>
  </button>`;
}
function vCartera() {
  if (S.cartera === null) return `<h1>Sponsors</h1><div class="card"><p>Encara no es pot llegir la cartera: falta actualitzar els permisos de la base de dades.</p></div>`;
  const act = S.cartera.filter(x => x.actiu !== false).sort((a, b) => (a.renovacio || "9999").localeCompare(b.renovacio || "9999") || a.nom.localeCompare(b.nom, "ca"));
  const baixa = S.cartera.filter(x => x.actiu === false);
  const diners = act.reduce((a, x) => a + (+x.import || 0), 0), pend = act.reduce((a, x) => a + (x.contra || []).filter(k => !k.fet).length, 0);
  return `<h1>Sponsors</h1>
    <p class="intro">${act.length ? `<b>${act.length}</b> sponsors · <b>${eurN(diners)}</b> per temporada · ${pend} ${pend === 1 ? "cosa" : "coses"} per donar-los.` : "Encara no hi ha cap sponsor a la cartera."}</p>
    ${!act.length && S.user.admin ? `<div class="card"><p>Pots carregar la cartera amb el fitxer <i>cartera_sponsors.json</i> a <b>Més → Importar dades</b>, o afegir-los un a un.</p></div>` : ""}
    <div class="llista">${act.map(spFila).join("")}</div>
    <button class="btn" data-sp-nou="">+ Afegir un sponsor</button>
    ${baixa.length ? `<details class="plegat"><summary>Ja no són sponsors (${baixa.length})</summary><div class="llista">${baixa.map(spFila).join("")}</div></details>` : ""}`;
}
const nivellSp = x => NIVELLS.find(n => n.nom === x.nivell);
function itemsPaquet(n) { const out = []; NIVELLS.filter(l => l.n <= n.n).forEach(l => l.items.forEach(t => { if (l.n < n.n && /Instagram|valla|activaci/i.test(t)) return; out.push(t); })); return out; }
function obreSp(id, push = true) {
  const x = (S.cartera || []).find(c => c.id === id); if (!x) return;
  S.sp = id; S.fitxa = "__sp"; if (push) history.pushState({ fitxa: "__sp" }, "");
  const c = x.contra || [], fetes = c.filter(k => k.fet).length, f = $("#fitxa");
  const tl = telLinks(x.tel), ml = mails(x.mail), dies = x.renovacio ? diesFins(x.renovacio) : null, niv = nivellSp(x);
  const y = f.classList.contains("on") ? f.scrollTop : 0;
  f.innerHTML = `
  <div class="fx-cap"><button class="tornar" data-tanca aria-label="Tornar">←</button><div><div class="fx-tipus">Sponsor${x.actiu === false ? " · ja no ho és" : ""}</div><h2>${esc(x.nom)}</h2><div class="f-sub">${esc([x.tipus, x.nivell].filter(Boolean).join(" · "))}</div></div></div>
  <div class="accions">
    ${tl[0] ? `<a class="acc" href="tel:${esc(tl[0].tel)}">📞<span>Trucar</span></a>` : ""}
    ${ml[0] ? `<a class="acc" href="mailto:${esc(ml.join(","))}">✉️<span>Correu</span></a>` : ""}
    ${tl.find(t => t.mobil) ? `<a class="acc" href="https://wa.me/${tl.find(t => t.mobil).wa}" target="_blank" rel="noopener">💬<span>WhatsApp</span></a>` : ""}
    ${x.contacteId && byId(x.contacteId) ? `<button class="acc" data-id="${esc(x.contacteId)}">📇<span>Fitxa</span></button>` : ""}
  </div>
  <div class="card situacio">
    <div class="sp-xifres"><div><span>Aporta</span><b>${x.import ? eurN(x.import) : "—"}</b><small>${esc([x.tipus, x.especie].filter(Boolean).join(" · ") || "Falta l'import")}</small></div>
      <div><span>Renovació</span><b>${x.renovacio ? esc(fmtData(x.renovacio)) : "—"}</b><small>${dies === null ? "Sense data" : dies < 0 ? `Fa ${-dies} dies` : dies === 0 ? "Avui" : `D'aquí a ${dies} dies`}</small></div></div>
    <div class="sit-qui">${x.responsable ? `<span>👤 El porta <b>${x.responsable === S.user.name ? "tu" : esc(x.responsable)}</b></span>` : `<span>Ningú no el porta.</span>`}</div>
    ${x.renovacio && x.actiu !== false ? `<button class="btn" data-sp-renova>✓ Ha renovat (fins al ${esc(fmtData(sumaAny(x.renovacio)))})</button>` : ""}
  </div>
  <div class="card"><h3>El que li hem de donar <small>${fetes}/${c.length}</small></h3>
    ${c.length ? `<div class="contra">${c.map((k, j) => `<div class="ck ${k.fet ? "fet" : ""}"><label><input type="checkbox" data-sp-ck="${j}" ${k.fet ? "checked" : ""}><span>${esc(k.t)}${k.fet && k.qui ? `<small>${esc(k.qui)} · ${esc(fmtData(k.quan))}</small>` : ""}</span></label><button class="x" data-sp-treu="${j}" aria-label="Treure">✕</button></div>`).join("")}</div>` : `<p class="petit">Encara no hi ha res apuntat.</p>`}
    <div class="dos-fila"><input id="spNouC" placeholder="Ex.: Post a Instagram amb el seu logo"><button class="btn petit-btn" data-sp-afegeix>Afegir</button></div>
    ${niv ? `<button class="btn-link" data-sp-paquet>Afegir el que inclou el paquet ${esc(niv.nom)}</button>` : ""}
  </div>
  <div class="card"><div class="card-cap"><h3>Dades</h3><button class="btn-link" data-sp-edita>Corregir</button></div>
    <div id="spDades">
      <div class="dada"><span>Persona de contacte</span>${esc(x.pc) || "—"}</div>
      <div class="dada"><span>Telèfon</span>${tl.length ? tl.map(t => `<a href="tel:${esc(t.tel)}">${esc(t.tel)}</a>`).join(" · ") : esc(x.tel) || "—"}</div>
      <div class="dada"><span>Correu</span>${ml.length ? ml.map(m => `<a href="mailto:${esc(m)}">${esc(m)}</a>`).join("<br>") : esc(x.mail) || "—"}</div>
      <div class="dada"><span>Sponsor des de</span>${x.inici ? esc(fmtData(x.inici)) : "—"}</div>
      ${x.notes ? `<div class="dada"><span>Notes</span>${esc(x.notes)}</div>` : ""}
    </div>
    <div id="spForm" class="fora">${formSp(x)}<button class="btn" data-sp-desa>Desar les dades</button>${S.user.admin ? `<button class="btn-link" data-sp-baixa>${x.actiu === false ? "Tornar-lo a posar com a sponsor" : "Ja no és sponsor"}</button>` : ""}</div>
  </div>
  ${(x.hist || []).length ? `<div class="card"><h3>Historial</h3><div class="feed">${x.hist.slice().reverse().map(h => `<div class="ev"><div class="ev-top"><b>${esc(h.qui)}</b></div><div class="ev-nota">${esc(h.t)}</div><div class="ev-quan">${fmtQuan(h.quan)}</div></div>`).join("")}</div></div>` : ""}`;
  f.classList.add("on"); document.body.classList.add("noscroll"); f.scrollTop = push ? 0 : y;
}
function formSp(x = {}) {
  const propi = x.nivell && !NIVELLS.some(n => n.nom === x.nivell);
  return `<label>Nom *</label><input id="spNom" value="${esc(x.nom || "")}">
    <div class="dos-fila"><div><label>Tipus</label><select id="spTipus">${["Diners", "Espècie", "Mixt"].map(t => `<option ${x.tipus === t ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div><label>Import (€/temporada)</label><input id="spImport" inputmode="decimal" value="${esc(x.import || "")}"></div></div>
    <label>En espècie <small>(si n'hi ha)</small></label><input id="spEspecie" value="${esc(x.especie || "")}" placeholder="Ex.: material, menjar als esdeveniments…">
    <label>Paquet</label><select id="spNivell"><option value="">—</option>${NIVELLS.map(n => `<option ${x.nivell === n.nom ? "selected" : ""}>${esc(n.nom)}</option>`).join("")}<option ${propi || x.nivell === "Acord propi" ? "selected" : ""} value="${esc(propi ? x.nivell : "Acord propi")}">${esc(propi ? x.nivell : "Acord propi")}</option></select>
    <div class="dos-fila"><div><label>Sponsor des de</label><input id="spInici" type="date" value="${esc(x.inici || "")}"></div><div><label>Renovació</label><input id="spRenov" type="date" value="${esc(x.renovacio || "")}"></div></div>
    <label>Qui el porta</label><select id="spResp"><option value="">Ningú</option>${S.noms.map(n => `<option ${x.responsable === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
    <label>Persona de contacte</label><input id="spPc" value="${esc(x.pc || "")}">
    <div class="dos-fila"><div><label>Telèfon</label><input id="spTel" inputmode="tel" value="${esc(x.tel || "")}"></div><div><label>Correu</label><input id="spMail" inputmode="email" value="${esc(x.mail || "")}"></div></div>
    <label>Notes</label><textarea id="spNotes" rows="3">${esc(x.notes || "")}</textarea>`;
}
function llegeixSp() {
  const g = s => ($(s)?.value || "").trim();
  return { nom: g("#spNom"), tipus: g("#spTipus"), import: Math.round(+g("#spImport").replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", ".")) || 0, especie: g("#spEspecie"), nivell: g("#spNivell"),
    inici: g("#spInici"), renovacio: g("#spRenov"), responsable: g("#spResp"), pc: g("#spPc"), tel: g("#spTel"), mail: g("#spMail"), notes: g("#spNotes") };
}
function formNouSp(cid) {
  const i = cid ? byId(cid) : null;
  S.fitxa = "__spnou"; history.pushState({ fitxa: "__spnou" }, "");
  S.spNou = i ? { nom: netejaNom(i.n), pc: val(i, "pc"), tel: val(i, "tel"), mail: mails(val(i, "mail"))[0] || "", responsable: segOf(i.id).responsable || S.user.name, tipus: "Diners", import: segOf(i.id).import || "", inici: avui(), renovacio: sumaAny(avui()), contacteId: i.id }
    : { tipus: "Diners", responsable: S.user.name, inici: avui() };
  const f = $("#fitxa");
  f.innerHTML = `<div class="fx-cap"><button class="tornar" data-tanca aria-label="Tornar">←</button><div><div class="fx-tipus">Cartera</div><h2>Nou sponsor</h2></div></div><div class="card">${formSp(S.spNou)}<button class="btn" data-sp-crea>Afegir a la cartera</button></div>`;
  f.classList.add("on"); document.body.classList.add("noscroll"); f.scrollTop = 0;
}
async function creaSp() {
  const d = llegeixSp(); if (!d.nom) return toast("Falta el nom");
  const ara = new Date().toISOString();
  const x = { ...d, contacteId: S.spNou?.contacteId || "", actiu: true, contra: [], hist: [{ qui: S.user.name, quan: ara, t: "L'ha afegit a la cartera" }], creat: ara, creatPer: S.user.name };
  try { const id = await S.store.addCartera(x); if (!S.cartera.some(c => c.id === id)) S.cartera = [...S.cartera, { ...x, id }]; toast("Afegit a la cartera ✓"); obreSp(id, false); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
async function desaSp(canvis, nota) {
  const x = (S.cartera || []).find(c => c.id === S.sp); if (!x) return;
  const ara = new Date().toISOString();
  const dades = { ...canvis, hist: nota ? [...(x.hist || []), { qui: S.user.name, quan: ara, t: nota }].slice(-80) : (x.hist || []), updatedBy: S.user.name, updatedAt: ara };
  try { await S.store.saveCartera(x.id, dades); Object.assign(x, dades); obreSp(x.id, false); }
  catch (e) { toast("No s'ha pogut desar: " + (e.code || e.message)); }
}
function clicSp(t) {
  const d = t.dataset;
  if (d.sp) { obreSp(d.sp); return true; }
  if (d.spNou !== undefined) { if (S.fitxa) tancaFitxa(false); formNouSp(d.spNou); return true; }
  if (t.hasAttribute("data-sp-crea")) { creaSp(); return true; }
  if (!S.sp || S.fitxa !== "__sp") return false;
  const x = S.cartera.find(c => c.id === S.sp); if (!x) return false;
  const c = x.contra || [];
  if (t.hasAttribute("data-sp-edita")) { $("#spForm").classList.toggle("fora"); $("#spDades").classList.toggle("fora"); t.textContent = $("#spForm").classList.contains("fora") ? "Corregir" : "Cancel·lar"; return true; }
  if (t.hasAttribute("data-sp-desa")) { const v = llegeixSp(); if (!v.nom) { toast("Falta el nom"); return true; } desaSp(v, "Ha corregit les dades"); return true; }
  if (t.hasAttribute("data-sp-renova")) {
    const nova = sumaAny(x.renovacio);
    if (confirm(`${x.nom} ha renovat fins al ${fmtData(nova)}? El que li hem de donar torna a quedar per fer.`)) desaSp({ inici: x.inici || x.renovacio, renovacio: nova, contra: c.map(k => ({ t: k.t, fet: false })) }, `Ha renovat fins al ${fmtData(nova)}`);
    return true;
  }
  if (t.hasAttribute("data-sp-afegeix")) { const v = $("#spNouC").value.trim(); if (!v) { toast("Escriu què li hem de donar"); return true; } desaSp({ contra: [...c, { t: v, fet: false }] }, "Ha afegit: " + v); return true; }
  if (t.hasAttribute("data-sp-paquet")) { const nous = itemsPaquet(nivellSp(x)).filter(v => !c.some(k => k.t === v)); desaSp({ contra: [...c, ...nous.map(v => ({ t: v, fet: false }))] }, `Ha afegit el que inclou el paquet ${x.nivell}`); return true; }
  if (d.spTreu !== undefined) { const k = c[+d.spTreu]; if (k && confirm(`Treure «${k.t}»?`)) desaSp({ contra: c.filter((_, j) => j !== +d.spTreu) }, "Ha tret: " + k.t); return true; }
  if (t.hasAttribute("data-sp-baixa")) { const fora = x.actiu !== false; if (confirm(fora ? `${x.nom} ja no és sponsor?` : `Tornar a posar ${x.nom} com a sponsor?`)) desaSp({ actiu: !fora }, fora ? "L'ha donat de baixa" : "L'ha tornat a posar com a sponsor"); return true; }
  return false;
}
function canviSp(e) {
  const t = e.target;
  if (t.dataset.spCk === undefined || !S.sp) return false;
  const x = S.cartera.find(c => c.id === S.sp), c = (x.contra || []).slice(), j = +t.dataset.spCk;
  c[j] = t.checked ? { ...c[j], fet: true, qui: S.user.name, quan: new Date().toISOString() } : { t: c[j].t, fet: false };
  desaSp({ contra: c }, (t.checked ? "Fet: " : "Per fer: ") + c[j].t);
  return true;
}

// ───────────── Mapa i ruta de visites ─────────────
async function carregaGeo() {
  if (S.geo) return S.geo;
  S.geo = (await idbGet("geo").catch(() => null)) || {};
  try { S.geo = { ...S.geo, ...(await S.store.loadGeo()) }; idbSet("geo", S.geo).catch(() => {}); } catch (e) { console.warn(e); }
  return S.geo;
}
async function obreMapa(items, ubica = false) {
  let ruta = []; try { ruta = JSON.parse(lsGet("ruta") || "[]").filter(id => byId(id)); } catch (_) {}
  S.mapa = { items: items.slice(0, 1800), ruta, loc: null, estat: "", map: null, capa: null, aturar: false };
  history.pushState({ mapa: 1 }, "");
  const m = $("#mapa");
  m.innerHTML = `<div class="fx-cap"><button class="tornar" data-mapa-tanca aria-label="Tornar">←</button><div class="fx-tit"><h2>Mapa</h2><div class="f-sub" id="mapaSub">${items.length.toLocaleString("ca-ES")} contactes</div></div><button class="btn-ruta" data-ruta-obre>🚗 Ruta <b id="rutaN">${ruta.length}</b></button></div>
    <div id="mapaCont" class="mapa-cont"><div class="buit">Carregant el mapa…</div></div>
    <div id="mapaBarra" class="mapa-barra"></div><div id="rutaPanel" class="ruta-panel fora"></div>`;
  m.classList.add("on"); document.body.classList.add("noscroll");
  try {
    const [mod] = await Promise.all([import("./mapa.js"), carregaGeo()]);
    S.mapaMod = mod;
    const L = await mod.carregaLeaflet();
    if (!S.mapa) return;
    $("#mapaCont").innerHTML = "";
    const map = L.map("mapaCont").setView([41.31, 2.0], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    S.mapa.map = map; S.mapa.capa = L.layerGroup().addTo(map);
    pintaMarcadors(true); barraMapa();
    if (ubica) localitzaMapa();
  } catch (e) { console.error(e); if ($("#mapaCont")) $("#mapaCont").innerHTML = `<div class="buit">No s'ha pogut carregar el mapa. Revisa la connexió.</div>`; }
}
function pintaMarcadors(ajusta) {
  const m = S.mapa; if (!m?.map) return;
  const L = window.L, pts = [];
  m.capa.clearLayers();
  m.items.forEach(i => {
    const c = S.geo[i.id]; if (!c) return; pts.push(c);
    const enRuta = m.ruta.includes(i.id);
    L.circleMarker(c, { radius: enRuta ? 9 : 7, color: enRuta ? "#1A1A1A" : "#fff", weight: enRuta ? 3 : 2, fillColor: COLOR[estatOf(i.id)] || "#9CA3AF", fillOpacity: .95 })
      .bindPopup(() => popupMapa(i)).addTo(m.capa);
  });
  if (ajusta && pts.length) m.map.fitBounds(pts, { padding: [30, 30], maxZoom: 15 });
}
function popupMapa(i) {
  const sg = segOf(i.id), enRuta = S.mapa.ruta.includes(i.id);
  return `<div class="pop"><b>${esc(i.n)}</b><div class="petit">${esc([i.a, i.p].filter(Boolean).join(", "))}</div><div class="pop-e">${chip(estatOf(i.id))}${sg.responsable ? ` <span class="petit">👤 ${esc(sg.responsable)}</span>` : ""}</div>
    <div class="pop-b"><button class="btn petit-btn" data-id="${esc(i.id)}">Fitxa</button><button class="btn sec petit-btn" data-ruta-${enRuta ? "treu" : "afegeix"}="${esc(i.id)}">${enRuta ? "Treure de la ruta" : "+ Ruta"}</button></div></div>`;
}
function barraMapa() {
  const m = S.mapa; if (!m || !$("#mapaBarra")) return;
  const amb = m.items.filter(i => S.geo[i.id]).length, no = m.items.filter(i => S.geo[i.id] === 0).length, falten = m.items.filter(i => S.geo[i.id] === undefined && (i.a || i.n)).length;
  $("#mapaBarra").innerHTML = m.estat === "ubicant" ? `<span>📍 Ubicant… ${m.fet}/${m.total}</span><button class="btn-link" data-mapa-atura>Aturar</button>`
    : `<span>${amb.toLocaleString("ca-ES")} al mapa${no ? ` · ${no} no trobats` : ""}${falten ? ` · ${falten.toLocaleString("ca-ES")} per ubicar` : ""}</span>${falten ? `<button class="btn petit-btn" data-mapa-ubica>📍 Ubicar-los${falten > 30 ? ` (≈ ${Math.ceil(falten * 1.5 / 60)} min)` : ""}</button>` : ""}`;
  $("#mapaSub").textContent = `${m.items.length.toLocaleString("ca-ES")} contactes · ${amb.toLocaleString("ca-ES")} al mapa`;
}
async function localitzaMapa() {
  const m = S.mapa; if (!m || m.estat === "ubicant") return;
  const pend = m.items.filter(i => S.geo[i.id] === undefined && (i.a || i.n));
  if (!pend.length) return;
  m.estat = "ubicant"; m.aturar = false; m.fet = 0; m.total = pend.length; barraMapa();
  let lot = {};
  const desa = async () => {
    const per = {}; Object.entries(lot).forEach(([id, c]) => { (per[S.mapaMod.clauPoble(byId(id)?.p)] ||= {})[id] = c; }); lot = {};
    for (const [k, parts] of Object.entries(per)) await S.store.saveGeo(k, parts).catch(e => console.warn(e));
    idbSet("geo", S.geo).catch(() => {});
  };
  for (const i of pend) {
    if (S.mapa !== m || m.aturar) break;
    try { const c = await S.mapaMod.localitza(i); S.geo[i.id] = c; lot[i.id] = c; }
    catch (e) { console.warn(e); if (/massa/.test(e.message)) await new Promise(r => setTimeout(r, 10000)); }
    m.fet++;
    if (S.mapa === m) { barraMapa(); if (S.geo[i.id]) pintaMarcadors(false); }
    if (Object.keys(lot).length >= 8) await desa();
    await new Promise(r => setTimeout(r, 1100));
  }
  await desa();
  m.estat = "";
  if (S.mapa === m) { barraMapa(); pintaMarcadors(false); toast(m.aturar ? "Aturat. Ho pots continuar quan vulguis." : "Fet ✓ Ja surten al mapa"); }
}
function desaRuta() { lsSet("ruta", JSON.stringify(S.mapa.ruta)); const n = $("#rutaN"); if (n) n.textContent = S.mapa.ruta.length; renderRuta(); pintaMarcadors(false); }
function renderRuta() {
  const m = S.mapa, p = $("#rutaPanel"); if (!m || !p || p.classList.contains("fora")) return;
  const parades = m.ruta.map(byId).filter(Boolean), ok = parades.filter(i => S.geo[i.id]);
  p.innerHTML = `<div class="sh-cap"><h3>🚗 Ruta de visites</h3><button class="x" data-ruta-tanca aria-label="Tancar">✕</button></div>
    ${parades.length ? `<ol class="ruta">${parades.map(i => `<li><button class="ruta-nom" data-id="${esc(i.id)}">${esc(i.n)}<small>${esc(i.p || "")}${S.geo[i.id] ? "" : " · sense ubicar"}</small></button><button class="x" data-ruta-treu="${esc(i.id)}" aria-label="Treure">✕</button></li>`).join("")}</ol>
      <div class="dos-fila"><button class="btn sec" data-ruta-ordena>📍 Ordenar des d'on sóc</button><button class="btn sec" data-ruta-buida>Buidar</button></div>
      ${ok.length ? `<a class="btn groc" href="${esc(S.mapaMod.urlRuta(ok.map(i => ({ c: S.geo[i.id] })), m.loc))}" target="_blank" rel="noopener">Obrir la ruta a Google Maps</a>` : ""}
      <p class="petit">Màxim 10 parades. Toca un punt del mapa i prem «+ Ruta» per afegir-ne.</p>`
    : `<p class="petit">Encara no hi ha parades. Toca un punt del mapa i prem «+ Ruta».</p>`}`;
}
function tancaMapa(back = true) {
  if (!S.mapa) return;
  S.mapa.aturar = true;
  try { S.mapa.map?.remove(); } catch (_) {}
  S.mapa = null; $("#mapa").classList.remove("on"); $("#mapa").innerHTML = "";
  if (!S.fitxa) document.body.classList.remove("noscroll");
  if (back && history.state?.mapa) { S.skipPop = true; history.back(); }
}
function clicMapa(t) {
  const d = t.dataset;
  if (t.hasAttribute("data-mapa")) { obreMapa(filtrats()); return true; }
  if (t.hasAttribute("data-mapa-tots")) { obreMapa(all(), true); return true; }
  if (!S.mapa) return false;
  const m = S.mapa;
  if (t.hasAttribute("data-mapa-tanca")) { tancaMapa(); return true; }
  if (t.hasAttribute("data-mapa-ubica")) { localitzaMapa(); return true; }
  if (t.hasAttribute("data-mapa-atura")) { m.aturar = true; return true; }
  if (t.hasAttribute("data-ruta-obre")) { $("#rutaPanel").classList.toggle("fora"); renderRuta(); return true; }
  if (t.hasAttribute("data-ruta-tanca")) { $("#rutaPanel").classList.add("fora"); return true; }
  if (d.rutaAfegeix) { if (m.ruta.length >= 10) { toast("Màxim 10 parades"); return true; } if (!m.ruta.includes(d.rutaAfegeix)) m.ruta.push(d.rutaAfegeix); m.map?.closePopup(); desaRuta(); toast("Afegit a la ruta ✓"); return true; }
  if (d.rutaTreu) { m.ruta = m.ruta.filter(id => id !== d.rutaTreu); m.map?.closePopup(); desaRuta(); return true; }
  if (t.hasAttribute("data-ruta-buida")) { m.ruta = []; desaRuta(); return true; }
  if (t.hasAttribute("data-ruta-ordena")) {
    if (!navigator.geolocation) { toast("Aquest mòbil no deixa saber on ets"); return true; }
    toast("Buscant on ets…");
    navigator.geolocation.getCurrentPosition(pos => {
      if (S.mapa !== m) return;
      m.loc = [pos.coords.latitude, pos.coords.longitude];
      const amb = m.ruta.filter(id => S.geo[id]).map(id => ({ id, c: S.geo[id] })), sense = m.ruta.filter(id => !S.geo[id]);
      m.ruta = [...S.mapaMod.ordena(amb, m.loc).map(p => p.id), ...sense]; desaRuta(); toast("Ruta ordenada ✓");
    }, () => toast("No s'ha pogut saber on ets. Revisa els permisos d'ubicació."), { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
    return true;
  }
  return false;
}
// Els botons dels globus del mapa: Leaflet hi atura alguns esdeveniments, així que els escoltem abans
document.addEventListener("click", e => {
  const t = e.target.closest(".leaflet-popup button"); if (!t) return;
  e.stopPropagation(); e.preventDefault();
  if (t.dataset.id) { obreFitxa(t.dataset.id); return; }
  clicMapa(t);
}, true);

// ───────────── Nou contacte ─────────────
function formNou() {
  const f = $("#fitxa"); S.fitxa = "__nou"; history.pushState({ fitxa: "__nou" }, "");
  f.innerHTML = `<div class="fx-cap"><button class="tornar" data-tanca>←</button><div><h2>Nou contacte</h2></div></div>
  <div class="card">
    <label>Què és?</label><select id="nT">${Object.entries(TIPUS).map(([k, v]) => `<option value="${k}" ${S.tipus === k ? "selected" : ""}>${v.un}</option>`).join("")}</select>
    <label>Nom *</label><input id="nN">
    <label>Poble</label><select id="nP">${[...POBLES, "Comarcal", "Altres"].map(p => `<option>${p}</option>`).join("")}</select>
    <label>Sector / col·lectiu / etapes</label><input id="nC">
    <label>Adreça</label><input id="nA">
    <label>Telèfon</label><input id="nTel" inputmode="tel">
    <label>Correu</label><input id="nMail" inputmode="email">
    <label>Persona de contacte</label><input id="nPc">
    <label>Notes</label><textarea id="nNt" rows="3"></textarea>
    <button class="btn" data-crea>Afegir</button>
    <p class="petit">El contacte quedarà a nom teu.</p>
  </div>`;
  f.classList.add("on"); document.body.classList.add("noscroll"); f.scrollTop = 0;
}
async function creaNou() {
  const g = s => $(s).value.trim();
  if (!g("#nN")) return toast("Falta el nom");
  const item = { t: g("#nT"), n: g("#nN"), p: g("#nP"), c: g("#nC"), a: g("#nA"), tel: g("#nTel"), mail: g("#nMail"), pc: g("#nPc"), nt: g("#nNt"), creatPer: S.user.name, creat: new Date().toISOString() };
  Object.keys(item).forEach(k => item[k] === "" && delete item[k]);
  const id = await S.store.addExtra(item);
  S.extra = [...S.extra.filter(x => x.id !== id), { ...item, id, extra: true }];
  await guarda(id, { estat: "Per contactar", responsable: S.user.name }, "Contacte nou afegit");
  toast("Afegit ✓"); obreFitxa(id, false);
}

// ───────────── Exportar / importar ─────────────
function exporta() {
  const cols = ["Tipus", "Nom", "Poble", "Categoria", "Mida/Prioritat/Tipus", "Adreça", "Telèfon", "Correu", "Persona de contacte", "Responsable", "Estat", "Últim contacte", "Proper pas", "Data proper pas", "Notes"];
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = all().map(i => { const s = segOf(i.id); return [TIPUS[i.t]?.un, i.n, i.p, i.c, i.g, i.a, val(i, "tel"), val(i, "mail"), val(i, "pc"), s.responsable, s.estat || "Per contactar", fmtData(s.ultimContacte), s.properPas, fmtData(s.properPasData), i.nt].map(q).join(";"); });
  const blob = new Blob(["﻿" + [cols.map(q).join(";"), ...rows].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `captacio_ttj_${avui()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function importa(file) {
  try {
    const seed = JSON.parse(await file.text());
    if (Array.isArray(seed.cartera) && !seed.items) {
      await S.store.importCartera(seed.cartera.map(x => ({ actiu: true, contra: [], hist: [], ...x, creat: new Date().toISOString(), creatPer: S.user.name })));
      toast(`Cartera importada ✓ ${seed.cartera.length} sponsors`); anarA("cartera"); return;
    }
    if (!Array.isArray(seed.items)) throw new Error("El fitxer no té el format esperat");
    toast("Important " + seed.items.length + " registres…");
    await S.store.importSeed(seed, { ambSeguiment: $("#ambSeg")?.checked });
    const b = await S.store.loadBase(); S.items = b.items; S.versio = b.versio;
    const eq = await S.store.loadEquip().catch(() => null);
    if (eq?.membres) { S.equip = { admins: [], ...eq }; S.noms = [...new Set(Object.values(eq.membres))]; S.user.name = eq.membres[S.user.email] || S.user.name; S.user.admin = (eq.admins || []).includes(S.user.email) || S.user.admin; }
    toast("Importat ✓ " + S.items.length + " registres"); S.vista = "inici"; render();
  } catch (e) { console.error(e); toast("Error: " + (e.code || e.message)); }
}

// ───────────── Esdeveniments ─────────────
let tCerca;
function anarA(v) { S.vista = v; if (S.fitxa) tancaFitxa(); render(); scrollTo(0, 0); }
document.addEventListener("click", e => {
  const t = e.target.closest("button, a, [data-tanca-sheet], [data-dos-tanca]"); if (!t) return;
  const d = t.dataset;
  if (clicDos(t) || clicEsc(t) || clicProp(t) || clicSp(t) || clicMapa(t)) return;
  if (t.matches("nav button")) { if (d.v === "buscar" && S.vista !== "buscar") S.resp = ""; anarA(d.v); return; }
  if (d.go) { anarA(d.go); return; }
  if (t.hasAttribute("data-ajuda")) { lsSet(AJUDA_KEY, null); anarA("inici"); return; }
  if (t.hasAttribute("data-ajuda-ok")) { lsSet(AJUDA_KEY, "1"); render(); return; }
  if (d.tipus) { S.tipus = d.tipus; S.extraF = ""; if (S.filtre === "f1" && d.tipus !== "E") S.filtre = ""; if (d.tipus !== "N" && S.poble === "Comarcal") S.poble = ""; S.n = PAGE; render(); return; }
  if (d.filtre !== undefined && t.classList.contains("fchip")) { S.filtre = d.filtre; S.n = PAGE; render(); return; }
  if (d.resp !== undefined && t.classList.contains("persona")) { Object.assign(S, { resp: d.resp, filtre: "", estat: "", poble: "", extraF: "", q: "", n: PAGE }); anarA("buscar"); return; }
  if (t.hasAttribute("data-treu-resp")) { S.resp = ""; S.n = PAGE; render(); return; }
  if (t.hasAttribute("data-neteja")) { Object.assign(S, { q: "", filtre: "", poble: "", estat: "", extraF: "", n: PAGE }); render(); return; }
  if (d.id && !t.closest("#fitxa")) { obreFitxa(d.id); return; }
  if (t.hasAttribute("data-more")) { S.n += PAGE * 2; render(); return; }
  if (t.hasAttribute("data-tanca")) { tancaFitxa(); return; }
  if (t.hasAttribute("data-mho")) { meLQuedo(); return; }
  if (t.hasAttribute("data-canvia")) { $("#canvia").classList.toggle("fora"); return; }
  if (t.hasAttribute("data-desa-resp")) { desaResp(); return; }
  if (t.hasAttribute("data-edita")) { $("#edita").classList.toggle("fora"); $("#dades").classList.toggle("fora"); t.textContent = $("#edita").classList.contains("fora") ? "Corregir" : "Cancel·lar"; return; }
  if (t.hasAttribute("data-desa-dades")) { desaDades(); return; }
  if (t.hasAttribute("data-apunta")) { obreSheet(); return; }
  if (t.hasAttribute("data-tanca-sheet")) { tancaSheet(); return; }
  if (d.acc) { const a = ACCIONS.find(x => x.k === d.acc); S.sheet.acc = a.k; S.sheet.quan = a.dies || null; renderSheet(); return; }
  if (t.hasAttribute("data-acc-enrere")) { S.sheet.acc = null; renderSheet(); return; }
  if (d.quan) { S.sheet.quan = d.quan; document.querySelectorAll(".qchip").forEach(b => b.classList.toggle("on", b === t)); $("#shData").classList.toggle("fora", d.quan !== "altra"); if (d.quan === "altra") $("#shData").focus(); return; }
  if (t.hasAttribute("data-desa-sheet")) { desaSheet(); return; }
  if (t.hasAttribute("data-nou")) { formNou(); return; }
  if (t.hasAttribute("data-afegeix-membre")) { afegeixMembre(); return; }
  if (d.treuMembre) { treuMembre(d.treuMembre); return; }
  if (t.hasAttribute("data-crea")) { creaNou(); return; }
  if (t.hasAttribute("data-export")) { exporta(); return; }
  if (t.hasAttribute("data-cal")) { descarregaIcs(byId(S.fitxa)); return; }
  if (t.hasAttribute("data-import")) { canviaImport(); return; }
  if (t.hasAttribute("data-edita-obj")) { S.editaObj = !S.editaObj; render(); return; }
  if (t.hasAttribute("data-desa-obj")) { desaObjectius(); return; }
  if (t.hasAttribute("data-sortir")) { S.store.signOut(); return; }
  if (t.id === "entra") { S.store.signIn().catch(err => toast("No s'ha pogut entrar: " + (err.code || err.message))); return; }
});
document.addEventListener("input", e => {
  if (inputEsc(e)) return;
  if (e.target.id === "cerca") { clearTimeout(tCerca); tCerca = setTimeout(() => { S.q = e.target.value; S.n = PAGE; const pos = e.target.selectionStart; render(); const c = $("#cerca"); c.focus(); c.setSelectionRange(pos, pos); }, 200); }
});
document.addEventListener("change", e => {
  if (canviDos(e) || canviEsc(e) || canviProp(e) || canviSp(e)) return;
  const f = e.target.dataset.f;
  if (f) { S[f] = e.target.value; S.n = PAGE; render(); return; }
  if (e.target.id === "fitxer" && e.target.files[0]) importa(e.target.files[0]);
});
addEventListener("popstate", () => {
  if (S.skipPop) { S.skipPop = false; return; }
  if (S.dos) { tancaDos(false); return; }
  if (S.esc) { tancaEsc(false); return; }
  if (S.prop) { tancaProp(false); return; }
  if (S.sheet) { tancaSheet(false); return; }
  if (S.fitxa) { tancaFitxa(false); return; }
  if (S.mapa) tancaMapa(false);
});

// ───────────── Arrencada ─────────────
function pantallaEntrada(msg) {
  $("#app").classList.add("fora");
  $("#entrada").innerHTML = `<div class="logo">TT<span>J</span></div><h1>Captació TTJ</h1><p>Empreses, entitats i escoles del club, en un sol lloc.</p>
    ${msg ? `<div class="avis">${msg}</div>` : ""}
    <button class="btn gran" id="entra">${DEMO ? "Entrar (mode demo)" : "Entrar amb Google"}</button>`;
}
(async () => {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  try { S.store = await createStore(); } catch (e) { console.error(e); pantallaEntrada("No s'ha pogut connectar. Revisa la connexió."); return; }
  let engegat = false;
  S.store.onUser(async u => {
    if (!u) { S.user = null; pantallaEntrada(); return; }
    let eq;
    try { eq = await S.store.loadEquip(); }
    catch (e) { pantallaEntrada(e.code === "permission-denied" ? `El compte <b>${esc(u.email)}</b> no té accés. Demana a en David que l'afegeixi.` : "No s'ha pogut connectar: " + esc(e.code || e.message)); S.store.signOut(); return; }
    S.equip = { membres: {}, admins: [], ...(eq || {}) };
    const membres = S.equip.membres;
    u.name = membres[u.email] || (u.displayName || u.email).split(" ")[0];
    u.admin = eq ? (eq.admins || []).includes(u.email) : true; // sense config encara: primer accés per importar
    S.noms = [...new Set(Object.values(membres))];
    if (!S.noms.includes(u.name)) S.noms.push(u.name);
    S.user = u; $("#app").classList.remove("fora"); $("#entrada").innerHTML = "";
    if (engegat) { render(); return; }
    engegat = true; render();
    try { const b = await S.store.loadBase(); S.items = b.items; S.versio = b.versio; }
    catch (e) { console.error(e); toast("Error carregant dades: " + (e.code || e.message)); }
    S.carregat = true;
    carregaInfoPlantilla();
    S.store.watchSeguiment(m => { S.seg = m; if (!S.fitxa) render(); });
    S.store.watchExtra(x => { S.extra = x; if (!S.fitxa) render(); });
    S.store.watchActivitat(a => { S.act = a; if (!S.fitxa && ["inici", "equip"].includes(S.vista)) render(); });
    S.store.watchCartera(c => { S.cartera = c; if (S.sp && S.fitxa === "__sp") obreSp(S.sp, false); else if (!S.fitxa) render(); });
    S.store.watchDes(dilluns(), a => { S.setmana = a; if (!S.fitxa && S.vista === "equip") render(); });
    S.store.loadObjectius().then(o => { S.objectius = o; if (S.vista === "equip" && !S.fitxa) render(); }).catch(() => {});
    render();
  });
})();
