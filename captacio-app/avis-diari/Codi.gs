// Avís diari de Captació TTJ.
// Cada matí (de dilluns a divendres, a les 8) envia a cada persona de l'equip un correu amb el que li toca:
// contactes amb el proper pas per a avui o endarrerit, reunions del dia i sponsors per renovar.
// Funciona amb el compte del club (ettcastelldefels@gmail.com), que és propietari del projecte de Firebase.
// Instal·lació: executar una vegada la funció «installa» (crea el programador) i acceptar els permisos.

const PROJECTE = "ttj-captacio";
const APP = "https://captacio-ttj.netlify.app";
const BASE = "https://firestore.googleapis.com/v1/projects/" + PROJECTE + "/databases/(default)/documents/";
const TANCATS = ["Col·labora", "Descartat"];

function installa() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "avisDiari").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("avisDiari").timeBased().atHour(8).everyDays().inTimezone("Europe/Madrid").create();
  Logger.log("Programat: cada dia a les 8 (Europe/Madrid). Dissabtes i diumenges no s'envia res.");
}

function prova() { avisDiari(true); } // envia només el resum a l'usuari que l'executa, encara que sigui cap de setmana

function avisDiari(nomesJo) {
  const ara = new Date();
  const dia = Number(Utilities.formatDate(ara, "Europe/Madrid", "u")); // 1 = dilluns … 7 = diumenge
  if (!nomesJo && dia >= 6) return;
  const avui = Utilities.formatDate(ara, "Europe/Madrid", "yyyy-MM-dd");
  const equip = document_("config/equip") || {};
  const membres = equip.membres || {}, admins = equip.admins || [];
  const noms = contactes_();
  const per = {};
  Object.values(membres).forEach(n => per[n] = { toca: [], reunions: [], sponsors: [] });

  colleccio_("seguiment").forEach(s => {
    const qui = s.responsable;
    if (!qui || !per[qui] || TANCATS.indexOf(s.estat) >= 0 || !s.properPasData || s.properPasData > avui) return;
    const c = noms[s._id] || { n: s._id, p: "" };
    const r = s.reunio && s.reunio.data === s.properPasData ? s.reunio : null;
    const fila = { nom: c.n, poble: c.p, pas: s.properPas || "Decidir què fer", data: s.properPasData, hora: r ? r.hora : "", tard: s.properPasData < avui };
    (r && r.data === avui ? per[qui].reunions : per[qui].toca).push(fila);
  });

  const nomsAdmins = admins.map(e => membres[e]).filter((n, i, a) => n && a.indexOf(n) === i);
  colleccio_("cartera").forEach(x => {
    if (x.actiu === false || !x.renovacio) return;
    const dies = Math.round((new Date(x.renovacio + "T12:00:00") - new Date(avui + "T12:00:00")) / 864e5);
    if (dies > 30) return;
    (x.responsable && per[x.responsable] ? [x.responsable] : nomsAdmins).forEach(n => per[n] && per[n].sponsors.push({ nom: x.nom, data: x.renovacio, dies: dies }));
  });

  // Una sola adreça per persona: la que no és la del club i, si en té dues, la de Gmail (la que fa servir per entrar)
  const correus = {};
  Object.keys(membres).forEach(c => (correus[membres[c]] = correus[membres[c]] || []).push(c.toLowerCase()));
  const tria = l => { const p = l.filter(c => c !== "ettcastelldefels@gmail.com"); return (p.find(c => /@gmail\.com$/.test(c)) || p[0] || l[0]); };
  const jo = Session.getActiveUser().getEmail().toLowerCase();
  Object.keys(correus).forEach(nom => {
    const correu = nomesJo ? (correus[nom].indexOf(jo) >= 0 ? jo : null) : tria(correus[nom]);
    if (!correu) return;
    const p = per[nom];
    if (!p) return;
    const total = p.toca.length + p.reunions.length + p.sponsors.length;
    if (!total) return;
    MailApp.sendEmail({ to: correu, name: "Captació TTJ", subject: "Captació TTJ · Avui et toca: " + total + (total === 1 ? " cosa" : " coses"), htmlBody: html_(nom, p) });
  });
}

function html_(nom, p) {
  const e = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const data = iso => { const d = new Date(iso + "T12:00:00"); return Utilities.formatDate(d, "Europe/Madrid", "dd/MM"); };
  const llista = (titol, files) => files.length ? '<h3 style="font-family:Arial;color:#7B2FBE;margin:18px 0 6px">' + titol + '</h3><ul style="padding-left:18px;margin:0">' + files.join("") + "</ul>" : "";
  const reunions = p.reunions.sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99")).map(f => '<li style="margin:4px 0"><b>' + e(f.hora || "Avui") + "</b> · " + e(f.nom) + (f.poble ? " (" + e(f.poble) + ")" : "") + "<br><span style=\"color:#6B6575\">" + e(f.pas) + "</span></li>");
  const toca = p.toca.sort((a, b) => a.data.localeCompare(b.data)).map(f => '<li style="margin:4px 0"><b>' + e(f.nom) + "</b>" + (f.poble ? " (" + e(f.poble) + ")" : "") + '<br><span style="color:' + (f.tard ? "#DC2626" : "#6B6575") + '">' + e(f.pas) + (f.tard ? " · endarrerit des del " + data(f.data) : "") + "</span></li>");
  const sponsors = p.sponsors.sort((a, b) => a.dies - b.dies).map(f => '<li style="margin:4px 0"><b>' + e(f.nom) + "</b> · " + (f.dies < 0 ? "renovació passada (" + data(f.data) + ")" : f.dies === 0 ? "renova avui" : "renova el " + data(f.data)) + "</li>");
  return '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1A1A1A;max-width:560px">' +
    '<div style="background:#7B2FBE;color:#fff;padding:14px 18px;border-radius:12px 12px 0 0;font-size:20px;font-weight:bold">CAPTACIÓ <span style="color:#F5C518">TTJ</span></div>' +
    '<div style="border:1px solid #E6E1EE;border-top:0;border-radius:0 0 12px 12px;padding:16px 18px">' +
    "<p>Bon dia, " + e(nom) + "! Això és el que tens per avui:</p>" +
    llista("Reunions d'avui", reunions) + llista("Et toca", toca) + llista("Sponsors per renovar", sponsors) +
    '<p style="margin-top:20px"><a href="' + APP + '" style="background:#F5C518;color:#1A1A1A;text-decoration:none;font-weight:bold;padding:10px 16px;border-radius:10px;display:inline-block">Obrir l\'app</a></p>' +
    '<p style="color:#6B6575;font-size:12px">T\'arriba perquè portes aquests contactes a l\'app Captació TTJ. Quan apuntis què ha passat, deixaran de sortir.</p></div></div>';
}

// ───── Firestore (REST, amb el compte del club) ─────
function crida_(url) {
  const r = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error("Firestore " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function valor_(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("mapValue" in v) return camps_(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(valor_);
  return null;
}
function camps_(f) { const o = {}; Object.keys(f).forEach(k => o[k] = valor_(f[k])); return o; }
function document_(ruta) { const d = crida_(BASE + ruta); return d ? camps_(d.fields || {}) : null; }
function colleccio_(nom) {
  let out = [], token = "";
  do {
    const d = crida_(BASE + nom + "?pageSize=300" + (token ? "&pageToken=" + encodeURIComponent(token) : ""));
    if (!d) break;
    (d.documents || []).forEach(x => { const o = camps_(x.fields || {}); o._id = x.name.split("/").pop(); out.push(o); });
    token = d.nextPageToken || "";
  } while (token);
  return out;
}
// Noms dels contactes: les llistes base (base/c0…) i els afegits per l'equip (extra)
function contactes_() {
  const m = {}, meta = document_("base/meta");
  if (meta) { let txt = ""; for (let i = 0; i < meta.chunks; i++) txt += document_("base/c" + i).d; JSON.parse(txt).forEach(x => m[x.id] = { n: x.n, p: x.p }); }
  colleccio_("extra").forEach(x => m[x._id] = { n: x.n, p: x.p });
  return m;
}
