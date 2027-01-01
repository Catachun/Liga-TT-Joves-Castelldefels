import { ELO_START, BADGE_POINTS } from "./elo.js";
// Ayudas para detectar perfiles repetidos o correos parecidos. Funciones puras (se prueban en tests/).

export const normText = (x) => (x || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
export const normEmail = (x) => (x || "").replace(/\s+/g, "").toLowerCase();

export function maskEmail(e) {
  const [u, d] = (e || "").split("@");
  if (!u) return "—";
  return `${u.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(4, u.length - 2)))}@${d || ""}`;
}

export function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// Perfiles activos cuyo correo se parece al escrito (misma parte antes de la @, o muy parecido).
export function similarEmailPlayers(typed, players, max = 4) {
  const want = normEmail(typed);
  if (!want) return [];
  const wantUser = want.split("@")[0];
  const out = [];
  players.forEach((p) => {
    if (p.active === false) return;
    const e = normEmail(p.familyEmail);
    if (!e || e === want) return;
    const user = e.split("@")[0];
    const sameUser = user === wantUser && wantUser.length >= 3;
    const contains = Math.min(user.length, wantUser.length) >= 5 && (user.includes(wantUser) || wantUser.includes(user));
    const close = contains || editDistance(e, want) <= 3 || (wantUser.length >= 4 && editDistance(user, wantUser) <= 2);
    if (sameUser || close) out.push(p);
  });
  return out.slice(0, max);
}

// Jugadores activos con el mismo nombre (sin tildes ni mayúsculas) o que uno contenga al otro.
export function playersWithSimilarName(name, players) {
  const n = normText(name);
  if (!n) return [];
  return players.filter((p) => p.active !== false && normText(p.name) === n);
}

// Grupos de posibles duplicados para el panel de admin. Familias con correo compartido NO cuentan.
export function duplicateCandidates(players) {
  const act = players.filter((p) => p.active !== false);
  const groups = [];
  const used = new Set();
  const byName = {};
  act.forEach((p) => { (byName[normText(p.name)] ||= []).push(p); });
  Object.values(byName).forEach((g) => {
    if (g.length > 1 && g[0].name) { groups.push({ reason: "name", players: g }); g.forEach((p) => used.add(p.id)); }
  });
  // mismo nombre de pila + apellido muy parecido (Didac / Dídac Manzano)
  const list = act.filter((p) => !used.has(p.id));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = normText(list[i].name), b = normText(list[j].name);
      if (a.length >= 5 && b.length >= 5 && editDistance(a, b) <= 1 && list[i].familyEmail !== list[j].familyEmail) {
        groups.push({ reason: "similar", players: [list[i], list[j]] });
      }
    }
  }
  return groups;
}

export function playersWithoutEmail(players) {
  return players.filter((p) => p.active !== false && !(p.familyEmail || "").includes("@"));
}

// Fusiona dos perfils del MATEIX jugador sense perdre res: suma partits, victòries, derrotes, títols
// i insígnies, i encadena l'historial per dates. L'ELO és additiu: el perfil més antic es queda tal com
// estava i al final se li suma el que l'altre va guanyar o perdre (sense comptar dues vegades els bonus
// de les insígnies que tenien tots dos). Funció pura; retorna els camps nous per al perfil que es queda.
export function mergePlayerStats(a, b) {
  const first = (p) => (p.matchHistory || [])[0]?.date || "9999";
  const [early, late] = first(a) <= first(b) ? [a, b] : [b, a];
  const startOf = (p) => (p.matchHistory || [])[0]?.eloBefore ?? ELO_START;
  const lateDelta = (late.elo ?? ELO_START) - startOf(late);
  const shift = (early.elo ?? ELO_START) - startOf(late);
  const bothBadges = (early.earnedBadges || []).filter((k) => (late.earnedBadges || []).includes(k) && k !== "group_first");
  const dupBonus = bothBadges.reduce((sum, k) => sum + Math.ceil((BADGE_POINTS[k] || 0) / 2), 0);
  const elo = Math.round((early.elo ?? ELO_START) + lateDelta - dupBonus);
  const hist = [
    ...(early.matchHistory || []),
    ...(late.matchHistory || []).map((m) => ({ ...m, eloBefore: (m.eloBefore ?? 0) + shift, eloAfter: (m.eloAfter ?? 0) + shift })),
  ];
  const sum = (k) => (early[k] || 0) + (late[k] || 0);
  return {
    elo,
    peakElo: Math.max(early.peakElo ?? 0, late.peakElo ?? 0, elo),
    played: sum("played"), wins: sum("wins"), losses: sum("losses"),
    matchHistory: hist,
    opponents: Array.from(new Set([...(early.opponents || []), ...(late.opponents || [])])),
    earnedBadges: Array.from(new Set([...(early.earnedBadges || []), ...(late.earnedBadges || [])])),
    refereed: sum("refereed"), podiums: sum("podiums"), goldTitles: sum("goldTitles"), silverTitles: sum("silverTitles"),
    groupFirsts: sum("groupFirsts"), founder: !!(early.founder || late.founder),
  };
}

// Perfils actius amb un nom igual o molt semblant al que s'escriu (majúscules, accents i petites errates no compten).
// "Arnau" avisa d'"ARNAU" i d'"Arnau Guzmán"; l'usuari decideix si és ell o un altre.
export function similarNamePlayers(typed, players, max = 5) {
  const want = normText(typed);
  if (want.length < 2) return [];
  const wt = want.split(" ");
  const out = players.filter((p) => {
    if (p.active === false) return false;
    const have = normText(p.name);
    if (!have) return false;
    if (have === want) return true;
    const ht = have.split(" ");
    if (ht[0] === wt[0] && (ht.length === 1 || wt.length === 1)) return true; // mateix nom de pila i un dels dos no té cognom
    if (Math.min(have.length, want.length) >= 5 && (have.includes(want) || want.includes(have))) return true;
    return Math.min(have.length, want.length) >= 5 && editDistance(have, want) <= 2;
  });
  return out.sort((a, b) => (b.played || 0) - (a.played || 0)).slice(0, max);
}

// Cerca per nom per entrar: tots els trossos escrits han d'aparèixer al nom (sense accents ni majúscules).
export function searchPlayersByName(typed, players, max = 6) {
  const toks = normText(typed).split(" ").filter(Boolean);
  if (!toks.length || normText(typed).length < 2) return [];
  return players
    .filter((p) => p.active !== false && toks.every((tk) => normText(p.name + " " + (p.nickname || "")).includes(tk)))
    .sort((a, b) => (b.played || 0) - (a.played || 0))
    .slice(0, max);
}
