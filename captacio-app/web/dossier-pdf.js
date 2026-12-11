// Genera el dossier de patrocini personalitzat per a una empresa.
// Parteix de la plantilla (el PDF del dossier v3, 14 pàgines) i hi afegeix:
//  · portada: targeta «Propuesta para» amb el logo i el lema amb el nom de l'empresa
//  · pàgina nova després de la portada: la proposta (per què encaixa, paquet, activacions, contacte)
//  · pàgines 07 i 08: el logo on posa «TU LOGO AQUÍ» (roba, vallas i lona)
//  · contraportada: qui l'envia
// Les coordenades són les del dossier v3 (A4, 594,96 × 841,92 pt). Si el disseny canvia, s'han de revisar.
import { NIVELLS, EXTRES, ACTIVACIONS, SECTORS } from "./dossier-textos.js";

const W = 594.96, H = 841.92;
const C = {
  lila: [123, 47, 190], groc: [245, 197, 24], negre: [26, 26, 26], text: [58, 53, 66], gris: [154, 148, 165],
  sub: [90, 85, 102], clar: [217, 211, 227], clar2: [207, 198, 220], lavanda: [245, 241, 250], blanc: [255, 255, 255]
};
// Caixes «TU LOGO AQUÍ» de la plantilla (x0, y0, x1, y1 des de dalt, en punts)
const CAIXES_ROBA = [[140.0, 239.3, 181.8, 257.5], [395.7, 223.8, 445.5, 245.0], [283.3, 464.1, 329.0, 481.8], [139.3, 637.7, 195.0, 659.2], [399.6, 631.0, 435.8, 647.7]];
const CAIXES_VALLES = [[199.0, 212.0, 276.0, 240.0], [320.0, 212.0, 397.0, 240.0]];
const LONA = [390.0, 362.2, 538.5, 447.0];

// Llibreries i fonts: es carreguen del CDN només quan es genera el primer dossier (el service worker les guarda)
const CDN = ["https://cdn.jsdelivr.net/npm/", "https://unpkg.com/"];
const LIBS = { PDFLib: "pdf-lib@1.17.1/dist/pdf-lib.min.js", fontkit: "@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js" };
const FONTS = {
  bebas: "@expo-google-fonts/bebas-neue@0.4.1/400Regular/BebasNeue_400Regular.ttf",
  reg: "@expo-google-fonts/dm-sans@0.4.2/400Regular/DMSans_400Regular.ttf",
  med: "@expo-google-fonts/dm-sans@0.4.2/500Medium/DMSans_500Medium.ttf",
  bold: "@expo-google-fonts/dm-sans@0.4.2/700Bold/DMSans_700Bold.ttf"
};
function script(src) {
  return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); ko(new Error("No s'ha pogut carregar " + src)); }; document.head.appendChild(s); });
}
async function ambCdn(fn) { let err; for (const c of CDN) { try { return await fn(c); } catch (e) { err = e; } } throw err; }
let eines = null;
export function carregaEines() {
  return eines ||= (async () => {
    for (const [g, p] of Object.entries(LIBS)) if (!window[g]) await ambCdn(c => script(c + p));
    const fonts = {};
    await Promise.all(Object.entries(FONTS).map(async ([k, p]) => {
      fonts[k] = new Uint8Array(await ambCdn(async c => { const r = await fetch(c + p); if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }));
    }));
    return { PDFLib: window.PDFLib, fontkit: window.fontkit, fonts };
  })().catch(e => { eines = null; throw e; });
}

export const eur = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " €";
// Les fonts només porten l'alfabet llatí: qualsevol altre caràcter es simplifica
const OK = /[ -~ -ÿ–—‘’“”…€•]/;
const netC = s => [...String(s ?? "")].map(ch => OK.test(ch) ? ch : (ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split("").filter(c => OK.test(c)).join(""))).join("").replace(/\s+/g, " ");
export const net = s => netC(s).trim();

export async function generaDossier({ PDFLib, fontkit }, plantilla, fontBytes, o) {
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, setCharacterSpacing } = PDFLib;
  const doc = await PDFDocument.load(plantilla);
  const np = doc.getPageCount();
  if (np !== 14) throw new Error(`El PDF pujat com a dossier general té ${np} pàgines i ha de ser el dossier v3, de 14. Cal tornar-lo a pujar a Més → Dossier de patrocini.`);
  doc.registerFontkit(fontkit);
  const F = {
    bebas: await doc.embedFont(fontBytes.bebas, { subset: true }),
    reg: await doc.embedFont(fontBytes.reg, { subset: true }),
    med: await doc.embedFont(fontBytes.med, { subset: true }),
    bold: await doc.embedFont(fontBytes.bold, { subset: true })
  };
  const col = c => rgb(c[0] / 255, c[1] / 255, c[2] / 255);
  const EMP = net(o.empresa);
  const logo = o.logo ? await doc.embedPng(o.logo.bytes) : null;

  // ───── utilitats de dibuix (coordenades des de dalt) ─────
  const amp = (s, f, mida, sp = 0) => f.widthOfTextAtSize(s, mida) + sp * Math.max(0, [...s].length - 1);
  function txt(pg, s, x, base, mida, f, c, sp = 0, opacity = 1) {
    s = netC(s); if (!s.trim()) return 0;
    if (sp) pg.pushOperators(pushGraphicsState(), setCharacterSpacing(sp));
    pg.drawText(s, { x, y: H - base, size: mida, font: f, color: col(c), opacity });
    if (sp) pg.pushOperators(popGraphicsState());
    return amp(s, f, mida, sp);
  }
  const txtC = (pg, s, cx, base, mida, f, c, sp = 0) => txt(pg, s, cx - amp(net(s), f, mida, sp) / 2, base, mida, f, c, sp);
  function rect(pg, x, y, w, h, c, r = 0, opacity = 1, vora = null) {
    if (!r) return pg.drawRectangle({ x, y: H - y - h, width: w, height: h, color: c ? col(c) : undefined, opacity, borderColor: vora ? col(vora.c) : undefined, borderWidth: vora ? vora.w : 0, borderDashArray: vora?.dash });
    r = Math.min(r, w / 2, h / 2);
    const p = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
    pg.drawSvgPath(p, { x, y: H - y, color: c ? col(c) : undefined, opacity, borderColor: vora ? col(vora.c) : undefined, borderWidth: vora ? vora.w : undefined, borderDashArray: vora?.dash });
  }
  function encaixa(iw, ih, w, h) { const k = Math.min(w / iw, h / ih); return { w: iw * k, h: ih * k }; }
  // Text amb estils barrejats: segments [{t, f, c}] → línies
  function linies(segs, mida, maxW) {
    const paraules = [];
    segs.forEach((sg, j) => { const lligat = j > 0 && !/^\s/.test(sg.t) && !/\s$/.test(segs[j - 1].t);
      net(sg.t).split(" ").forEach((p, i) => { if (p) paraules.push({ t: p, f: sg.f, c: sg.c, enganxa: i === 0 && lligat && paraules.length > 0 }); }); });
    const out = []; let cur = [], w = 0;
    for (const p of paraules) {
      const pw = amp(p.t, p.f, mida), esp = cur.length && !p.enganxa ? amp(" ", p.f, mida) : 0;
      if (cur.length && w + esp + pw > maxW && !p.enganxa) { out.push(cur); cur = []; w = 0; }
      const e2 = cur.length && !p.enganxa ? amp(" ", p.f, mida) : 0;
      cur.push({ ...p, x: w + e2 }); w += e2 + pw;
    }
    if (cur.length) out.push(cur);
    return out;
  }
  function paragraf(pg, segs, x, base, mida, maxW, lh, dibuixa = true) {
    const ls = linies(segs, mida, maxW);
    if (dibuixa) ls.forEach((l, i) => l.forEach(p => txt(pg, p.t, x + p.x, base + i * lh, mida, p.f, p.c)));
    return ls.length;
  }
  // Logo (o el nom de l'empresa, si no n'hi ha) dins d'una caixa
  function posaLogo(pg, x, y, w, h, { fons = true, r = 2.5, pad = 3 } = {}) {
    const fosc = !!(logo && o.logo.fosc);
    if (fons) rect(pg, x, y, w, h, fosc ? C.negre : C.blanc, r);
    if (logo) {
      const m = encaixa(logo.width, logo.height, w - 2 * pad, h - 2 * pad);
      pg.drawImage(logo, { x: x + (w - m.w) / 2, y: H - y - h + (h - m.h) / 2, width: m.w, height: m.h });
    } else nomCaixa(pg, x + pad, y + pad, w - 2 * pad, h - 2 * pad, fosc ? C.blanc : C.negre);
  }
  function nomCaixa(pg, x, y, w, h, c) {
    const nom = EMP.toUpperCase();
    for (let mida = Math.min(h * 0.8, 40); mida >= 4; mida -= 0.5) {
      const ls = linies([{ t: nom, f: F.bebas }], mida, w);
      const lh = mida * 0.95, alt = ls.length * lh;
      if (ls.length <= 3 && alt <= h && ls.every(l => l[l.length - 1].x + amp(l[l.length - 1].t, F.bebas, mida) <= w + 0.1)) {
        const top = y + (h - alt) / 2;
        ls.forEach((l, i) => { const lw = l[l.length - 1].x + amp(l[l.length - 1].t, F.bebas, mida); l.forEach(p => txt(pg, p.t, x + (w - lw) / 2 + p.x, top + i * lh + mida * 0.82, mida, F.bebas, c)); });
        return;
      }
    }
  }
  const tall = (s, f, mida, maxW, sp = 0) => { s = net(s); if (amp(s, f, mida, sp) <= maxW) return s; while (s.length > 1 && amp(s + "…", f, mida, sp) > maxW) s = s.slice(0, -1); return s.trim() + "…"; };

  // ───── 1. Portada ─────
  const p0 = doc.getPage(0);
  {
    const x = 404, w = 148, y = 60, ix = x + 12, iw = w - 24;
    let alt;
    if (logo) alt = 22 + 52 + 26;
    else { let mida = 26; while (mida > 15 && linies([{ t: EMP.toUpperCase(), f: F.bebas }], mida, iw).length > 3) mida -= 1; o._mp = mida; alt = 24 + linies([{ t: EMP.toUpperCase(), f: F.bebas }], mida, iw).length * mida * 0.95 + 12; }
    rect(p0, x + 1.5, y + 2.5, w, alt, [0, 0, 0], 10, 0.35);
    rect(p0, x, y, w, alt, C.blanc, 10);
    txtC(p0, "PROPUESTA PARA", x + w / 2, y + 15, 6.5, F.bold, C.lila, 1.6);
    if (logo) {
      posaLogo(p0, ix, y + 22, iw, 52, { fons: !!o.logo.fosc, r: 4, pad: o.logo.fosc ? 5 : 0 });
      txtC(p0, tall(EMP, F.bold, 8.5, iw), x + w / 2, y + 22 + 52 + 15, 8.5, F.bold, C.negre);
    } else {
      const mida = o._mp, ls = linies([{ t: EMP.toUpperCase(), f: F.bebas }], mida, iw);
      ls.forEach((l, i) => { const lw = l[l.length - 1].x + amp(l[l.length - 1].t, F.bebas, mida); l.forEach(p => txt(p0, p.t, x + (w - lw) / 2 + p.x, y + 24 + i * mida * 0.95 + mida * 0.78, mida, F.bebas, C.negre)); });
    }
    // Lema: «… una oportunidad de negocio para [Empresa].»
    rect(p0, 38, 700, W - 60, 96, C.negre);
    const n = paragraf(p0, [{ t: "Un club de tenis de mesa donde compites si quieres, pero cabe todo el mundo. Y una oportunidad de negocio para", f: F.reg, c: C.blanc }, { t: " " + EMP, f: F.med, c: C.groc }, { t: ".", f: F.reg, c: C.blanc }], 60.4, 722.4, 14, 474, 19.5);
    rect(p0, 42.8, 709.5, 3.7, n * 19.5 - 0.7, C.groc);
  }

  // ───── 07 · Roba ─────
  const p7 = doc.getPage(6);
  CAIXES_ROBA.forEach(([x0, y0, x1, y1]) => posaLogo(p7, x0 - 1.5, y0 - 1.5, x1 - x0 + 3, y1 - y0 + 3, { r: 2, pad: 2 }));
  // ───── 08 · Vallas i lona ─────
  const p8 = doc.getPage(7);
  CAIXES_VALLES.forEach(([x0, y0, x1, y1]) => posaLogo(p8, x0, y0, x1 - x0, y1 - y0, { r: 3, pad: 3 }));
  {
    const [x0, y0, x1, y1] = LONA, w = x1 - x0;
    rect(p8, x0, y0, w, y1 - y0, o.logo?.fosc ? C.negre : C.blanc);
    txtC(p8, tall("POSICIÓN 2 · " + EMP.toUpperCase(), F.bold, 5.8, w - 16, 0.9), x0 + w / 2, y0 + 9.6, 5.8, F.bold, C.gris, 0.9);
    posaLogo(p8, x0 + 14, y0 + 18, w - 28, y1 - y0 - 28, { fons: false, pad: 0 });
  }

  // ───── Contraportada: qui l'envia ─────
  const pz = doc.getPage(13), rem = o.remitent || {};
  if (rem.nom && !(rem.nom === "David" && !rem.tel)) {
    rect(pz, 158, 701, 300, 19, C.negre);
    const nomComplet = net(rem.nomComplet || rem.nom);
    const w1 = txt(pz, nomComplet, 161.6, 714.4, 10.5, F.bold, C.blanc);
    if (rem.rol) txt(pz, " · " + rem.rol, 161.6 + w1, 714.4, 10.5, F.reg, C.clar2);
    if (rem.tel) { rect(pz, 226, 723, 140, 16, C.negre); txt(pz, rem.tel, 229.6, 734.4, 10, F.reg, C.blanc); }
  }

  // ───── Pàgina nova: la proposta ─────
  const niv = NIVELLS.find(v => v.n === +o.nivell) || NIVELLS[0];
  const sec = SECTORS.find(s => s.k === o.sector) || SECTORS[SECTORS.length - 1];
  const extres = EXTRES.filter(e => (o.extres || []).includes(e.k));
  const acts = (o.acts || sec.acts).map(k => ACTIVACIONS[k]).filter(Boolean).slice(0, 3);
  const pp = doc.insertPage(1, [W, H]);
  const dataTxt = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric" }).format(o.data || new Date());

  function maqueta(k, dibuixa) {
    const D = dibuixa, X = 42.7, R = 552.8, CW = R - X, TX = 138.9, TW = R - 22 - TX;
    const s = v => v * k;
    let y;
    // capçalera
    if (D) txt(pp, "PROPUESTA PERSONALIZADA", 42.5, 48.6, 8, F.bold, C.lila, 2.4);
    if (D) txt(pp, "UNA PROPUESTA PARA", 42.5, 83.3, 34, F.bebas, C.negre);
    let mt = 34; while (mt > 24 && amp(EMP.toUpperCase(), F.bebas, mt) > CW) mt -= 1;
    const lt = linies([{ t: EMP.toUpperCase(), f: F.bebas, c: C.lila }], mt, CW).slice(0, 2);
    lt.forEach((l, i) => l.forEach(p => D && txt(pp, p.t, 42.5 + p.x, 115.5 + i * mt * 0.95, mt, F.bebas, C.lila)));
    y = 115.5 + (lt.length - 1) * mt * 0.95 + 15.7;
    if (D) rect(pp, 42.8, y, 56.2, 4.6, C.groc);
    y += 4.6 + s(23);
    const intro = [...(o.salutacio ? [{ t: `Hola, ${o.salutacio}. `, f: F.reg, c: C.text }] : []),
      { t: "Hemos preparado este dossier pensando en ", f: F.reg, c: C.text }, { t: EMP, f: F.bold, c: C.negre },
      { t: ". En esta página tienes lo que creemos que mejor encaja contigo; en el resto, todos los detalles del club.", f: F.reg, c: C.text }];
    const fi = s(11), lhi = s(16.5);
    const ni = paragraf(pp, intro, 42.5, y, fi, CW, lhi, D);
    y += (ni - 1) * lhi + s(16);

    // targeta 01: per què encaixa
    const ft = s(9.6), lh = s(13.6), fb = s(9), lhb = s(12.6);
    let t1 = y, cy = t1 + s(29);
    const titol1 = amp(`¿Por qué encaja con ${EMP}?`, F.bebas, s(19)) <= TW ? `¿Por qué encaja con ${EMP}?` : "¿Por qué encaja contigo?";
    let yy = cy + s(17);
    const nt = linies([{ t: sec.text, f: F.reg, c: C.text }], ft, TW).length;
    yy += (nt - 1) * lh + s(20);
    const yIdeas = yy; yy += s(15);
    const actLines = acts.map(a => linies([{ t: a.nom + ". ", f: F.bold, c: C.negre }, { t: a.det, f: F.reg, c: C.text }], fb, TW - 12).length);
    const actY = []; acts.forEach((a, i) => { actY.push(yy); yy += (actLines[i] - 1) * lhb + s(16.5); });
    let b1 = yy - s(16.5) + s(17);
    if (D) {
      rect(pp, X, t1, CW, b1 - t1, C.lavanda, 8);
      txt(pp, "01", 56.7, t1 + s(47.2), s(46), F.bebas, C.lila);
      txt(pp, titol1, TX, cy, s(19), F.bebas, C.negre);
      paragraf(pp, [{ t: sec.text, f: F.reg, c: C.text }], TX, cy + s(17), ft, TW, lh);
      txt(pp, "IDEAS PARA EMPEZAR", TX, yIdeas, s(7.4), F.bold, C.lila, 1.6);
      acts.forEach((a, i) => { rect(pp, TX, actY[i] - s(5.6), s(4), s(4), C.groc); paragraf(pp, [{ t: a.nom + ". ", f: F.bold, c: C.negre }, { t: a.det, f: F.reg, c: C.text }], TX + 12, actY[i], fb, TW - 12, lhb); });
    }

    // targeta 02: el que proposem
    const t2 = b1 + s(11), c2 = t2 + s(29);
    yy = c2 + s(38);
    const yNiv = yy; // nom del nivell + preu
    yy += s(18);
    const yBase = yy; yy += s(15);
    const dues = niv.items.length > 4, colW = dues ? (TW - 14) / 2 : TW;
    const itLines = niv.items.map(t => linies([{ t, f: F.reg }], fb, colW - 11).length);
    const itY = []; let ya = yy, yb = yy;
    niv.items.forEach((t, i) => {
      if (!dues || i < Math.ceil(niv.items.length / 2)) { itY.push([0, ya]); ya += (itLines[i] - 1) * lhb + s(15); }
      else { itY.push([1, yb]); yb += (itLines[i] - 1) * lhb + s(15); }
    });
    yy = Math.max(ya, yb);
    let yExtres = null, exY = [];
    if (extres.length) {
      yy += s(4); yExtres = yy; yy += s(15);
      extres.forEach(e => { exY.push(yy); yy += linies([{ t: e.nom + " · " + eur(e.preu) + ". ", f: F.bold }, { t: e.det + ".", f: F.reg }], fb, TW - 11).length * lhb + s(2.4); });
      yy -= s(2.4); yy += s(3);
    }
    const total = niv.preu + extres.reduce((a, e) => a + e.preu, 0);
    const yTot = yy + s(7);
    const b2 = yTot + s(17);
    if (D) {
      rect(pp, X, t2, CW, b2 - t2, C.negre, 8);
      txt(pp, "02", 56.7, t2 + s(47.2), s(46), F.bebas, C.groc);
      txt(pp, "Lo que te proponemos", TX, c2, s(19), F.bebas, C.blanc);
      txt(pp, `NIVEL ${niv.n}${niv.max ? " · MÁX. 2 POR TEMPORADA" : ""}`, TX, c2 + s(16), s(7.2), F.bold, C.clar2, 1.5);
      const wn = txt(pp, niv.nom.toUpperCase(), TX, yNiv + s(6), s(26), F.bebas, C.groc);
      txt(pp, `${eur(niv.preu)} /temporada`, TX + wn + s(9), yNiv + s(6), s(15), F.bebas, C.blanc);
      txt(pp, niv.base, TX, yBase + s(6), fb, F.med, C.clar);
      niv.items.forEach((t, i) => { const [cI, yI] = itY[i]; const xI = TX + (cI ? colW + 14 : 0); txt(pp, "•", xI, yI + s(6), fb, F.bold, C.groc); paragraf(pp, [{ t, f: F.reg, c: C.blanc }], xI + 11, yI + s(6), fb, colW - 11, lhb); });
      if (extres.length) {
        txt(pp, "Y POR SEPARADO", TX, yExtres + s(6), s(7.2), F.bold, C.clar2, 1.5);
        extres.forEach((e, i) => { txt(pp, "+", TX, exY[i] + s(6), fb, F.bold, C.groc); paragraf(pp, [{ t: e.nom + " · " + eur(e.preu) + ". ", f: F.bold, c: C.blanc }, { t: e.det + ".", f: F.reg, c: C.clar }], TX + 11, exY[i] + s(6), fb, TW - 11, lhb); });
      }
      rect(pp, TX, yTot - s(5), TW, 0.7, [64, 58, 72]);
      const wt = txt(pp, extres.length ? `Total: ${eur(total)} por temporada` : `${eur(total)} por temporada`, TX, yTot + s(9), s(9.6), F.bold, C.groc);
      txt(pp, " · pago único o en dos plazos", TX + wt, yTot + s(9), s(8.4), F.reg, C.clar);
    }

    // targeta 03: així quedaria
    const t3 = b2 + s(11), c3 = t3 + s(29), LW = s(112), LH = s(52);
    const tw3 = TW - LW - 16;
    const t3txt = logo ? "Hemos colocado tu logo en la portada y en los espacios libres de la ropa, las vallas y la lona del club. Lo verás en las páginas 07 y 08."
      : `Hemos colocado el nombre de ${EMP} en la ropa, las vallas y la lona del club: lo verás en las páginas 07 y 08. Con tu logo quedará todavía mejor.`;
    const n3 = linies([{ t: t3txt, f: F.reg }], ft, tw3).length;
    const b3 = Math.max(c3 + s(17) + (n3 - 1) * lh + s(17), t3 + LH + s(26));
    if (D) {
      rect(pp, X, t3, CW, b3 - t3, C.lavanda, 8);
      txt(pp, "03", 56.7, t3 + s(47.2), s(46), F.bebas, C.lila);
      txt(pp, "Así quedaría tu marca", TX, c3, s(19), F.bebas, C.negre);
      paragraf(pp, [{ t: t3txt, f: F.reg, c: C.text }], TX, c3 + s(17), ft, tw3, lh);
      const lx = R - 16 - LW, ly = t3 + (b3 - t3 - LH) / 2;
      posaLogo(pp, lx, ly, LW, LH, { r: 6, pad: 6 });
    }

    // contacte
    const t4 = b3 + s(11), rem = o.remitent || {};
    const b4 = t4 + s(78);
    if (D) {
      rect(pp, X, t4, CW, b4 - t4, C.lila, 8);
      txt(pp, "¿Hablamos?", 56.7, t4 + s(34), s(30), F.bebas, C.blanc);
      txt(pp, "Te proponemos una reunión breve,", 56.7, t4 + s(50), s(9), F.reg, C.clar);
      txt(pp, "en tu empresa o en nuestra sala.", 56.7, t4 + s(62), s(9), F.reg, C.clar);
      const nomC = net(rem.nomComplet || rem.nom || "David Garcia");
      const w1 = txt(pp, nomC, TX + s(110), t4 + s(25), s(11), F.bold, C.blanc);
      txt(pp, " · " + (rem.rol || "Presidente y Director Técnico"), TX + s(110) + w1, t4 + s(25), s(9.6), F.reg, C.clar);
      const tel = rem.tel || "613 040 168";
      [["TELÉFONO", tel], ["EMAIL", "ettcastelldefels@gmail.com"], ["WEB", "ttjovescastelldefels.com"]].forEach(([a, b], i) => {
        txt(pp, a, TX + s(110), t4 + s(42) + i * s(13), s(6.8), F.bold, C.groc, 1.4);
        txt(pp, b, TX + s(110) + s(58), t4 + s(42) + i * s(13), s(9.4), F.reg, C.blanc);
      });
    }
    // peu
    if (D) {
      const w0 = txt(pp, "CLUB TENNIS TAULA ", 42.5, 819.3, 7, F.reg, C.gris);
      txt(pp, "JOVES DE CASTELLDEFELS", 42.5 + w0, 819.3, 7, F.bold, C.lila);
      const d = `Preparado el ${dataTxt}`; txt(pp, d, 552 - amp(d, F.reg, 7), 819.3, 7, F.reg, C.gris);
    }
    return b4;
  }
  let k = 1;
  while (k > 0.8 && maqueta(k, false) > 796) k -= 0.02;
  maqueta(k, true);

  doc.setTitle(`Dossier de patrocinio · Club Tennis Taula Joves de Castelldefels · ${EMP}`);
  doc.setAuthor("Club Tennis Taula Joves de Castelldefels");
  doc.setSubject(`Propuesta de patrocinio 2026–2027 para ${EMP}`);
  doc.setCreator("Captació TTJ"); doc.setProducer("Captació TTJ");
  return await doc.save();
}
