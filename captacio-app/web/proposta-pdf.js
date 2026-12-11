// Proposta en PDF per a entitats (programes socials) i escoles («Escoles a taula!»), en català.
// Es genera al mòbil, sense plantilla: colors i fonts de la marca, i l'escut del club.
// Dades: programes.js (horaris i preus) i el projecte «Escoles a taula!» (17/11/2026). Sense xifres ni preus pendents.
import { PROGRAMES, CLUB } from "./programes.js";

const W = 595.28, H = 841.89, M = 46;
const C = { lila: [123, 47, 190], groc: [245, 197, 24], negre: [26, 26, 26], text: [58, 53, 66], sub: [104, 98, 116], gris: [154, 148, 165],
  lavanda: [245, 241, 250], vora: [226, 219, 236], verd: [22, 130, 74], blanc: [255, 255, 255] };
const OK = /[ -~ -ÿ–—‘’“”…€•]/;
const net = s => [...String(s ?? "")].map(ch => OK.test(ch) ? ch : ch.normalize("NFKD").replace(/[̀-ͯ]/g, "").split("").filter(c => OK.test(c)).join("")).join("").replace(/\s+/g, " ").trim();

export async function generaProposta({ PDFLib, fontkit, fonts }, o) {
  const { PDFDocument, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const F = { bebas: await doc.embedFont(fonts.bebas, { subset: true }), reg: await doc.embedFont(fonts.reg, { subset: true }),
    med: await doc.embedFont(fonts.med, { subset: true }), bold: await doc.embedFont(fonts.bold, { subset: true }) };
  const escut = o.escut ? await doc.embedPng(o.escut) : null;
  const col = c => rgb(c[0] / 255, c[1] / 255, c[2] / 255);
  const NOM = net(o.entitat);
  const esEscola = o.tipus === "S";

  // ───── utilitats (coordenades des de dalt) ─────
  const amp = (s, f, m) => f.widthOfTextAtSize(net(s), m);
  const txt = (pg, s, x, base, m, f, c, op = 1) => { s = net(s); if (s) pg.drawText(s, { x, y: H - base, size: m, font: f, color: col(c), opacity: op }); return amp(s, f, m); };
  function rect(pg, x, y, w, h, c, r = 0) {
    if (!r) return pg.drawRectangle({ x, y: H - y - h, width: w, height: h, color: col(c) });
    r = Math.min(r, w / 2, h / 2);
    pg.drawSvgPath(`M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: H - y, color: col(c) });
  }
  function linies(s, f, m, maxW) {
    const out = []; let cur = "";
    for (const p of net(s).split(" ")) { const prova = cur ? cur + " " + p : p; if (cur && amp(prova, f, m) > maxW) { out.push(cur); cur = p; } else cur = prova; }
    if (cur) out.push(cur);
    return out;
  }

  // ───── pàgines i flux ─────
  const pags = [];
  let pg, y;
  function novaPag(primera) {
    pg = doc.addPage([W, H]); pags.push(pg);
    if (primera) {
      rect(pg, 0, 0, W, 142, C.lila);
      rect(pg, 0, 142, W, 5, C.groc);
      if (escut) pg.drawImage(escut, { x: M - 6, y: H - 24 - 94, width: 94, height: 94 });
      const tx = M + 104, tw = W - tx - M;
      txt(pg, esEscola ? "ESCOLES A TAULA!" : "PROPOSTA DE COL·LABORACIÓ", tx, 66, 32, F.bebas, C.groc);
      let mida = 15; while (mida > 10 && linies("Per a " + NOM, F.bold, mida, tw).length > 2) mida -= 0.5;
      linies("Per a " + NOM, F.bold, mida, tw).slice(0, 2).forEach((l, i) => txt(pg, l, tx, 92 + i * (mida + 3), mida, F.bold, C.blanc));
      txt(pg, `${CLUB.nom} · Esport i inclusió`, tx, 128, 8.5, F.reg, C.blanc, 0.85);
      y = 172;
    } else {
      rect(pg, 0, 0, W, 6, C.lila);
      if (escut) pg.drawImage(escut, { x: W - M - 26, y: H - 16 - 26, width: 26, height: 26 });
      txt(pg, esEscola ? "ESCOLES A TAULA!" : "PROPOSTA DE COL·LABORACIÓ", M, 34, 13, F.bebas, C.lila);
      txt(pg, "Per a " + NOM, M + amp(esEscola ? "ESCOLES A TAULA!" : "PROPOSTA DE COL·LABORACIÓ", F.bebas, 13) + 8, 33.5, 8.5, F.med, C.sub);
      y = 64;
    }
  }
  const lloc = h => { if (y + h > H - 64) novaPag(false); };
  function titol(s, seguent = 70) { lloc(42 + seguent); y += 6; txt(pg, s, M, y + 16, 19, F.bebas, C.lila); rect(pg, M, y + 21, 34, 3, C.groc); y += 32; }
  function paragraf(s, { m = 10, f = F.reg, c = C.text, x = M, w = W - 2 * M, lh = 1.45, despres = 8 } = {}) {
    const ls = linies(s, f, m, w);
    ls.forEach(l => { lloc(m * lh); txt(pg, l, x, y + m, m, f, c); y += m * lh; });
    y += despres;
  }
  function vinyetes(items, { m = 10, numerat = false } = {}) {
    items.forEach((it, i) => {
      const [neg, resta] = Array.isArray(it) ? it : [null, it];
      const x = M + 18, w = W - 2 * M - 18;
      const cap = neg ? net(neg) + " " : "";
      const ls = linies(cap + resta, F.reg, m, w);
      lloc(ls.length * m * 1.45 + 4);
      if (numerat) { rect(pg, M, y + 0.5, 13, 13, C.lila, 6.5); const n = String(i + 1); txt(pg, n, M + 6.5 - amp(n, F.bold, 8) / 2, y + 10, 8, F.bold, C.blanc); }
      else rect(pg, M + 4, y + m * 0.45, 5, 5, C.groc, 2.5);
      ls.forEach((l, j) => {
        if (j === 0 && neg && l.startsWith(net(neg))) { const wn = txt(pg, net(neg), x, y + m, m, F.bold, C.negre); txt(pg, l.slice(net(neg).length), x + wn + F.reg.widthOfTextAtSize(" ", m), y + m, m, F.reg, C.text); }
        else txt(pg, l, x, y + m, m, F.reg, C.text);
        y += m * 1.45;
      });
      y += 4;
    });
    y += 4;
  }
  function xifres(items) {
    const n = items.length, gap = 10, w = (W - 2 * M - gap * (n - 1)) / n, h = 52;
    lloc(h + 12);
    items.forEach(([gran, petit], i) => {
      const x = M + i * (w + gap);
      rect(pg, x, y, w, h, C.lavanda, 8);
      txt(pg, gran, x + 12, y + 27, 24, F.bebas, C.lila);
      linies(petit, F.med, 8, w - 20).slice(0, 2).forEach((l, j) => txt(pg, l, x + 12, y + 39 + j * 9.5, 8, F.med, C.sub));
    });
    y += h + 10;
  }
  // Targeta de programa: títol, estat, files (Quan, On…) i descripció
  function targeta(p) {
    const x = M, w = W - 2 * M, ix = x + 18, iw = w - 30;
    const files = [["Quan", p.quan], ["On", p.on], p.qui ? ["Entrenador", p.qui] : null, p.preu ? ["Preu", p.preu] : null].filter(Boolean);
    const fl = files.map(([k, v]) => linies(v, F.reg, 9.5, iw - 72));
    const dl = linies(p.desc, F.reg, 9.5, iw);
    const h = 16 + 20 + fl.reduce((a, l) => a + l.length * 13, 0) + 6 + dl.length * 13.5 + 12;
    lloc(h + 10);
    rect(pg, x, y, w, h, C.lavanda, 9); rect(pg, x, y, 5, h, C.lila);
    txt(pg, p.nom.toUpperCase(), ix, y + 26, 18, F.bebas, C.negre);
    const etq = p.estat === "actiu" ? "EN MARXA" : "GRUP OBERT · BUSQUEM PARTICIPANTS";
    const ew = amp(etq, F.bold, 7) + 14;
    rect(pg, x + w - ew - 12, y + 12, ew, 16, p.estat === "actiu" ? C.verd : C.groc, 8);
    txt(pg, etq, x + w - ew - 5, y + 23, 7, F.bold, p.estat === "actiu" ? C.blanc : C.negre);
    let yy = y + 44;
    files.forEach(([k], i) => { txt(pg, k, ix, yy, 8.5, F.bold, C.lila); fl[i].forEach((l, j) => txt(pg, l, ix + 72, yy + j * 13, 9.5, F.reg, C.text)); yy += fl[i].length * 13; });
    yy += 6;
    dl.forEach((l, j) => txt(pg, l, ix, yy + j * 13.5, 9.5, F.reg, C.sub));
    y += h + 10;
  }
  function fase(num, titolF, items) {
    const x = M, w = W - 2 * M, ix = x + 46, iw = w - 60;
    const ls = items.map(t => linies(t, F.reg, 9.5, iw - 12));
    const h = 40 + ls.reduce((a, l) => a + l.length * 13 + 3, 0) + 8;
    lloc(h + 10);
    rect(pg, x, y, w, h, C.lavanda, 9);
    rect(pg, x + 12, y + 12, 24, 24, C.lila, 12); txt(pg, num, x + 24 - amp(num, F.bebas, 16) / 2, y + 30, 16, F.bebas, C.groc);
    txt(pg, titolF.toUpperCase(), ix, y + 30, 17, F.bebas, C.negre);
    let yy = y + 48;
    ls.forEach(l => { rect(pg, ix, yy - 6.5, 4.5, 4.5, C.groc, 2.2); l.forEach((t, j) => txt(pg, t, ix + 12, yy + j * 13, 9.5, F.reg, C.text)); yy += l.length * 13 + 3; });
    y += h + 10;
  }
  function taulaSessio(files) {
    const x = M, w = W - 2 * M, rh = 20;
    lloc(files.length * rh + 6);
    files.forEach(([min, bloc], i) => {
      if (i % 2 === 0) rect(pg, x, y, w, rh, C.lavanda);
      txt(pg, min, x + 10, y + 13.5, 9, F.bold, C.lila);
      txt(pg, bloc, x + 70, y + 13.5, 9.5, F.reg, C.text);
      y += rh;
    });
    y += 12;
  }
  function quadres(items) {
    const gap = 10, w = (W - 2 * M - gap) / 2;
    for (let i = 0; i < items.length; i += 2) {
      const fila = items.slice(i, i + 2).map(([t, d]) => ({ t, ls: linies(d, F.reg, 9.5, w - 24) }));
      const h = 32 + Math.max(...fila.map(f => f.ls.length)) * 13 + 8;
      lloc(h + gap);
      fila.forEach((f, j) => { const x = M + j * (w + gap); rect(pg, x, y, w, h, C.lavanda, 8); txt(pg, f.t.toUpperCase(), x + 12, y + 22, 15, F.bebas, C.lila); f.ls.forEach((l, k) => txt(pg, l, x + 12, y + 38 + k * 13, 9.5, F.reg, C.text)); });
      y += h + gap;
    }
    y += 4;
  }
  function contacte() {
    const r = o.remitent || {}, h = 100;
    lloc(h + 10); y += 4;
    rect(pg, M, y, W - 2 * M, h, C.lila, 12);
    txt(pg, "PARLEM-NE", M + 22, y + 30, 24, F.bebas, C.groc);
    txt(pg, r.nomC || "", M + 22, y + 52, 12.5, F.bold, C.blanc);
    txt(pg, r.rol || "", M + 22, y + 67, 9.5, F.reg, C.blanc, 0.9);
    txt(pg, r.tel || CLUB.tel, M + 22, y + 86, 12.5, F.bold, C.groc);
    const cx = W / 2 + 30;
    [CLUB.mail, CLUB.web, "Instagram " + CLUB.insta].forEach((s, i) => txt(pg, s, cx, y + 50 + i * 16, 10, F.med, C.blanc));
    y += h + 10;
  }

  // ───── contingut ─────
  novaPag(true);
  const sal = (o.salutacio || "").trim();
  if (sal) paragraf(`Bon dia, ${sal}:`, { f: F.bold, c: C.negre, despres: 4 });
  if (esEscola) {
    paragraf(`Som el ${CLUB.nom}, una entitat esportiva sense ànim de lucre fundada el 2021. Entrenem a l'Institut Josep Lluís Sert i a l'Institut Les Marines, des d'infants que comencen fins a equips que competeixen a Segona Nacional.`);
    paragraf(`Volem portar el tennis de taula a ${NOM}: un taller dins l'horari d'Educació Física i una jornada final amb les famílies, sense gestió administrativa per al centre. El tennis de taula es pot començar sense experiència, a qualsevol edat i nivell, i tothom hi juga des del primer dia.`);
  } else {
    paragraf(`Som el ${CLUB.nom}, una entitat esportiva sense ànim de lucre fundada el 2021. La nostra missió és promoure el tennis de taula com a eina de formació esportiva, desenvolupament personal i integració social, en un entorn segur, estructurat i accessible.`);
    paragraf(`Us proposem col·laborar perquè les persones que ateneu ho puguin aprofitar. El nostre lema ho resumeix: Esport i inclusió.`);
  }
  if (!esEscola) xifres([["2021", "any de fundació"], ["98", "jugadors federats"], ["8", "equips en competició"], ["2", "sales: Sert i Les Marines"]]);

  if (esEscola) {
    titol("COM FUNCIONA");
    fase("1", "Taller a l'escola", ["Una sessió d'1 hora per grup-classe, dins l'horari d'Educació Física.", "Monitors del club: un per cada 8 alumnes com a màxim.", "Taules, pales i pilotes aportades pel club.", "Al gimnàs o a l'aula polivalent de l'escola."]);
    fase("2", "Jornada final amb les famílies", ["Una trobada al club, a l'Institut Josep Lluís Sert o a l'Institut Les Marines.", "Partits per equips de l'alumnat, exhibició dels jugadors del club i prova oberta per a les famílies.", "L'escola pot fer només el taller o també la jornada final."]);
    paragraf("Pensat per a l'alumnat de primària. El taller encaixa amb el currículum d'Educació Física (Decret 175/2022) i es pot presentar al professorat com a recurs didàctic: el club té una guia didàctica per al professorat.", { m: 9.5, c: C.sub });
    titol("UNA SESSIÓ D'1 HORA", 112);
    taulaSessio([["0–5'", "Repte inicial i normes de seguretat"], ["5–13'", "Escalfament: coneixem la pilota i la pala"], ["13–45'", "Quatre estacions rotatives de 8 minuts"], ["45–57'", "Joc final: mini-partits per equips, amb àrbitre i anotador"], ["57–60'", "Tancament i invitació a la jornada final"]]);
    titol("QUÈ TREBALLA L'ALUMNAT", 90);
    quadres([["Motriu", "Coordinació ull-mà, reflexos i equilibri."], ["Cognitiu", "Atenció, anticipació i càlcul de punts."], ["Social", "Cooperació, respecte a les normes i arbitratge."], ["Emocional", "Gestió de la frustració i de l'error."]]);
    titol("COM HO FEM");
    vinyetes([["Inclusió.", "Abans del taller parlem amb el professorat per adaptar les activitats a l'alumnat que ho necessiti."], ["Sempre acompanyats.", "Els monitors del club i el professorat, sempre presents a la sala."], ["Imatges.", "No fem fotos ni vídeos de l'alumnat sense l'autorització de l'escola i de les famílies."], ["Una persona de referència.", "El club us acompanya durant tot el procés."]]);
    titol("COM PARTICIPAR-HI");
    vinyetes([["Contacte.", "Ens truqueu o ens escriviu i us expliquem el projecte, sense cap compromís. També us el podem presentar al centre."], ["Acord.", "Fixem el taller, els grups i les dates amb l'escola."], ["Taller i jornada.", "Els monitors del club venen a l'escola, i després l'alumnat i les famílies vénen al club."], ["Seguiment.", "Una breu valoració amb el professorat després del taller."]], { numerat: true });
    paragraf("I després? Qui vulgui continuar pot venir al grup d'Iniciació del club, per a infants a partir de 6 anys. Les famílies s'inscriuen directament al club: el centre no ha de gestionar res.", { m: 9.5, c: C.sub });
  } else {
    const progs = (o.progs && o.progs.length ? o.progs : Object.keys(PROGRAMES)).filter(k => PROGRAMES[k]);
    titol(progs.length > 1 ? "ELS GRUPS QUE US PROPOSEM" : "EL GRUP QUE US PROPOSEM");
    progs.forEach(k => targeta(PROGRAMES[k]));
    titol("COM HO PODEM FER");
    vinyetes([["Fer-ho arribar", "a les persones que ateneu: us passem el cartell i tota la informació."], ["Venir a veure una sessió,", "amb qui vulgueu i sense cap compromís."], ["Formalitzar la col·laboració", "amb una carta o un conveni, si us encaixa."]], { numerat: true });
    titol("COM TREBALLEM");
    vinyetes([["No cal experiència.", "Tothom juga des del primer dia, a qualsevol edat i nivell."], ["Sessions pràctiques", "i sense contacte físic, amb entrenadors del club."], ["Imatges.", "No fem fotos ni vídeos de les persones participants sense la seva autorització."]]);
    const altres = Object.keys(PROGRAMES).filter(k => !progs.includes(k));
    if (altres.length) {
      titol("ALTRES GRUPS DEL CLUB");
      vinyetes(altres.map(k => { const p = PROGRAMES[k]; return [p.nom + ":", `${p.quan.toLowerCase()}, ${p.on}${p.estat === "obert" ? " (grup obert, busquem participants)" : ""}.`]; }), { m: 9.5 });
    }
  }
  contacte();

  // Peu de pàgina
  const dataTxt = (o.data || new Date()).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" });
  pags.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 40 }, end: { x: W - M, y: 40 }, thickness: 0.6, color: col(C.vora) });
    txt(p, `${CLUB.nom} · ${CLUB.web} · Castelldefels, ${dataTxt}`, M, H - 26, 7.5, F.reg, C.gris);
    const n = `${i + 1} / ${pags.length}`; txt(p, n, W - M - amp(n, F.med, 7.5), H - 26, 7.5, F.med, C.gris);
  });
  doc.setTitle(`${esEscola ? "Escoles a taula!" : "Proposta de col·laboració"} · ${NOM}`);
  doc.setAuthor(CLUB.nom); doc.setCreator("Captació TTJ"); doc.setLanguage("ca");
  return await doc.save();
}
