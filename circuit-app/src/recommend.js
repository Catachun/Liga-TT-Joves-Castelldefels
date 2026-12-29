// Recomanació de format i de taules segons els jugadors inscrits i el temps que hi ha.
// Funcions pures (es proven a tests/sim.mjs). Les estimacions són aproximades.
import { recommendTournament } from "./elo.js";

export const MIN_TABLES = 2;
export const MAX_TABLES = 9;
const BUFFER_MIN = 10; // marge per sorteig, canvis i retards

const pairs = (k) => (k * (k - 1)) / 2;
const perMatch = (bestOf) => (bestOf === 3 ? 10 : 14);

// "17:30" -> 1050 (minuts del dia); null si no es pot llegir
export function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Minuts de joc disponibles segons l'horari de la jornada ({start, end}); 180 si no hi ha final.
export function availableMinutes(schedule) {
  const s = toMinutes(schedule?.start), e = toMinutes(schedule?.end);
  if (s != null && e != null && e > s) return e - s;
  return 180;
}

// Rondes màximes del sistema suís: n-1 (tothom contra tothom). Les que càpiguen en el temps, si no hi caben totes.
export function swissRoundsFor(n) {
  return Math.max(1, n - 1);
}

// Rondes de suís que caben: min(n-1, les que entren en el temps disponible), mínim 1.
export function swissRoundsThatFit(n, tables, bestOf, minutes) {
  const perRound = Math.ceil(Math.floor(n / 2) / tables) * perMatch(bestOf);
  const fit = Math.floor(Math.max(0, minutes - BUFFER_MIN) / perRound);
  return Math.max(1, Math.min(swissRoundsFor(n), fit));
}

function groupSizes(n, numGroups) {
  const base = Math.floor(n / numGroups), extra = n % numGroups;
  return Array.from({ length: numGroups }, (_, g) => base + (g < extra ? 1 : 0));
}

// Minuts estimats d'un format amb unes taules i uns sets.
export function estimateFormat(format, n, tables, bestOf, numGroups) {
  const pm = perMatch(bestOf);
  if (format === "suis") {
    const rounds = swissRoundsFor(n);
    return rounds * Math.ceil(Math.floor(n / 2) / tables) * pm;
  }
  // un grup de s jugadors només pot ocupar floor(s/2) taules alhora: més taules que això no ajuden
  const conc = (sizes, tb) => Math.max(1, Math.min(tb, sizes.reduce((a, s) => a + Math.floor(s / 2), 0)));
  if (format === "nivellats") {
    const sizes = groupSizes(n, numGroups);
    const m1 = sizes.reduce((a, s) => a + pairs(s), 0);
    const maxSize = Math.max(...sizes);
    const tiers = [];
    for (let r = 0; r < maxSize; r++) {
      const tier = sizes.filter((s) => s > r).length;
      if (tier > 1) tiers.push(tier);
    }
    const m2 = tiers.reduce((a, s) => a + pairs(s), 0);
    return (Math.ceil(m1 / conc(sizes, tables)) + Math.ceil(m2 / conc(tiers, tables))) * pm;
  }
  // grups + quadre Or/Plata
  const sizes = groupSizes(n, numGroups);
  const m1 = sizes.reduce((a, s) => a + pairs(s), 0);
  const bracket = Math.max(0, n - 2);
  const bconc = Math.max(1, Math.min(tables, Math.floor(n / 2)));
  return (Math.ceil(m1 / conc(sizes, tables)) + Math.ceil(bracket / bconc)) * pm;
}

// El suís és viable si hi ha taules per a tota una ronda (la app no l'ordena per torns).
export function viable(format, n, tables) {
  return format !== "suis" || Math.floor(n / 2) <= tables;
}

export const FORMATS = ["grups", "nivellats", "suis"];

// Compara els tres formats amb unes taules i un temps disponible i en recomana un.
// numGroups: nombre de grups triat per a "grups" (per defecte, el recomanat).
export function planOptions({ n, tables, minutes, numGroups }) {
  const rec = recommendTournament(n);
  const ng = numGroups || rec.numGroups;
  const bestOfs = [...new Set([rec.bestOf, 3])];
  const options = FORMATS.map((format) => {
    const g = format === "suis" ? rec.numGroups : ng;
    if (format === "suis") {
      const full = swissRoundsFor(n);
      const cands = bestOfs.map((bo) => {
        const rounds = swissRoundsThatFit(n, tables, bo, minutes);
        return { bestOf: bo, rounds, minutes: rounds * Math.ceil(Math.floor(n / 2) / tables) * perMatch(bo) };
      });
      const pick = cands.find((c) => c.rounds >= full) || cands.reduce((a, b) => (b.rounds > a.rounds ? b : a));
      return { format, numGroups: g, bestOf: pick.bestOf, rounds: pick.rounds, minutes: pick.minutes, fits: pick.rounds >= Math.min(full, 4), viable: viable(format, n, tables) };
    }
    const cands = bestOfs.map((bo) => ({ bestOf: bo, minutes: estimateFormat(format, n, tables, bo, g) }));
    const ok = cands.find((c) => c.minutes <= minutes - BUFFER_MIN); // millor sets possible que hi càpiga
    const pick = ok || cands[cands.length - 1]; // si no hi cap, el més ràpid (3 sets)
    return { format, numGroups: g, bestOf: pick.bestOf, minutes: pick.minutes, fits: !!ok, viable: viable(format, n, tables) };
  });
  // Criteri de David: amb 8 o 9 jugadors, sistema suís
  const swissPreferred = n >= 8 && n <= 9 ? options.find((o) => o.format === "suis" && o.viable) : null;
  const recommended = swissPreferred
    || options.find((o) => o.fits && o.viable)
    || [...options].filter((o) => o.viable).sort((a, b) => a.minutes - b.minutes)[0]
    || options[0];
  return { options, recommended: recommended.format, bestOf: recommended.bestOf, numGroups: recommended.numGroups, rounds: recommended.rounds || null };
}

// Taules recomanades per a un format: les mínimes amb què no es perd temps de debò respecte a MAX_TABLES.
export function recommendTables(format, n, bestOf, numGroups) {
  const best = estimateFormat(format, n, MAX_TABLES, bestOf, numGroups);
  for (let t = MIN_TABLES; t <= MAX_TABLES; t++) {
    if (!viable(format, n, t)) continue;
    if (estimateFormat(format, n, t, bestOf, numGroups) <= best * 1.1) return t;
  }
  return MAX_TABLES;
}

// Pla complet que mostra la pantalla d'inici de jornada: formats comparats amb les taules triades
// (o, si no n'hi ha, amb les recomanades) i les taules recomanades per al format recomanat.
export function fullPlan({ n, schedule, tablesChosen, numGroups }) {
  const minutes = availableMinutes(schedule);
  const first = planOptions({ n, tables: MAX_TABLES, minutes, numGroups });
  const tablesRec = recommendTables(first.recommended, n, first.bestOf, first.numGroups);
  const tables = tablesChosen ?? tablesRec;
  const plan = planOptions({ n, tables, minutes, numGroups });
  return { ...plan, minutes, tables, tablesRec };
}
