import React from "react";
import { useLang } from "./i18n";
import { divisionFor, peakEloFor, ELO_START } from "./elo";

// Mateix cromo que l'app de socios (forma, colors per divisió), amb les dades del Circuit.
const FORMA = "M160 14 C180 36 222 38 250 14 C262 40 284 50 312 48 L322 424 C322 450 300 458 260 466 C214 476 180 486 170 500 C160 486 126 476 80 466 C40 458 18 450 18 424 L28 48 C56 50 78 40 90 14 C118 38 140 36 160 14 Z";
// [fons, franja clara, franja fosca, vora, text, text de dalt]
const COLORS = {
  bronze: ["#C88A52", "#D69C66", "#B87A44", "#7A4A22", "#2E1808", "#FFFFFF"],
  plata: ["#D5D9DE", "#E6E9ED", "#B9C0C8", "#737C86", "#1B1F24", "#1B1F24"],
  or: ["#E9C45A", "#F5D77A", "#D3A93A", "#8A6A14", "#2A2005", "#2A2005"],
  plati: ["#D9EEE9", "#ECF8F5", "#B4D8CF", "#4E8478", "#10332D", "#10332D"],
  diamant: ["#9BE3F5", "#C3F0FB", "#6CCBE5", "#1B7A96", "#07303F", "#07303F"],
  llegenda: ["#2A1248", "#3D1D68", "#1A0A30", "#F5C518", "#F5C518", "#FFFFFF"],
};
const L = {
  ca: { w: "Victòries", l: "Derrotes", p: "Partits", pc: "% Vict.", s: "Ratxa", pk: "Màx.", elo: "ELO", m: "partits", v: "victòries" },
  es: { w: "Victorias", l: "Derrotas", p: "Partidos", pc: "% Vict.", s: "Racha", pk: "Máx.", elo: "ELO", m: "partidos", v: "victorias" },
  en: { w: "Wins", l: "Losses", p: "Matches", pc: "Win %", s: "Streak", pk: "Peak", elo: "ELO", m: "matches", v: "wins" },
};

export default function Cromo({ player }) {
  const { t, lang } = useLang();
  const tx = L[lang] || L.ca;
  const elo = Math.round(player.elo || ELO_START);
  const div = divisionFor(elo);
  const [fons, clar, fosc, vora, text, dalt] = COLORS[div.key] || COLORS.bronze;
  const hist = (player.matchHistory || []).slice();
  const vic = player.wins || 0;
  const der = player.losses || 0;
  const jug = player.played || vic + der;
  let ratxa = 0;
  for (let i = hist.length - 1; i >= 0 && hist[i].result === "win"; i--) ratxa++;
  const forma = hist.slice(-5).map((m) => m.result === "win");
  const foto = player.selfieUrl || player.photoURL;
  const PART = ["van", "der", "de", "del", "la", "i", "den", "von"];
  const titol = (w) => (w ? (PART.includes(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()) : w);
  const [prenom, ...resta] = String(player.name || "").trim().split(/\s+/).map(titol);
  const gran = resta.length ? resta.join(" ") : prenom;
  const clip = `cromo-${player.id}`;
  const stats = [
    [tx.w, vic], [tx.l, der], [tx.p, jug], [tx.pc, vic + der > 0 ? Math.round((vic * 100) / (vic + der)) + "%" : "–"],
    [tx.s, ratxa], [tx.pk, Math.round(peakEloFor(player))],
  ];
  const T = (x, y, mida, fill, s, extra) => <text x={x} y={y} fontSize={mida} fill={fill} {...extra}>{s}</text>;
  const mig = { textAnchor: "middle" };
  return (
    <svg className="fifa" viewBox="0 0 340 512" role="img" aria-label={`Cromo de ${player.name}`}>
      <defs><clipPath id={clip}><path d={FORMA} /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="340" height="512" fill={fons} />
        <path d="M340 30 L340 110 L0 320 L0 240 Z" fill={clar} />
        <path d="M340 150 L340 180 L0 390 L0 360 Z" fill={fosc} />
        {foto ? <image href={foto} x="116" y="58" width="196" height="210" preserveAspectRatio="xMidYMid slice" />
          : <g fill={fosc}><circle cx="218" cy="132" r="48" /><path d="M126 268 C128 208 168 186 218 186 C268 186 308 208 310 268 Z" /></g>}
        <rect y="266" width="340" height="246" fill={fons} />
        <rect y="266" width="340" height="3" fill={vora} />
      </g>
      <path d={FORMA} fill="none" stroke={vora} strokeWidth="9" />
      {T(72, 124, 60, dalt, elo, { ...mig, fontWeight: 700, textLength: elo >= 1000 ? 72 : 64, lengthAdjust: "spacingAndGlyphs" })}
      {T(72, 152, 18, dalt, tx.elo, { ...mig, opacity: 0.8 })}
      {T(72, 176, 20, dalt, t(`division_${div.key}`), mig)}
      <rect x="44" y="188" width="56" height="40" rx="6" fill="#7B2FBE" />
      {T(72, 217, 25, "#F5C518", "TTJ", mig)}
      {resta.length > 0 && T(170, 289, 20, text, prenom, mig)}
      {T(170, 324, gran.length > 16 ? 28 : 38, text, gran, mig)}
      {stats.map(([etiqueta, val], i) => {
        const x = i % 2 === 0 ? 52 : 184, y = 358 + Math.floor(i / 2) * 27;
        return <g key={i}>{T(x, y, 16, text, etiqueta)}{T(x + 104, y, 22, text, val, { textAnchor: "end", fontWeight: 700 })}</g>;
      })}
      <g fontSize="13" fill={text}>
        {jug > 0 ? <>
          <text x="170" y="463" textAnchor="middle">{vic}V · {der}D</text>
          {forma.map((g, i) => <circle key={i} cx={238 + i * 9} cy="459" r="3.5" fill={g ? "#1E8E4A" : "#C0392B"} stroke="#fff" strokeWidth="0.8" />)}
        </> : <text x="170" y="463" textAnchor="middle">TT Joves Castelldefels</text>}
      </g>
    </svg>
  );
}
