// Partidos pendientes y "ahora se juega" de una jornada en curso. Funciones puras (se prueban en tests/).

const asArr = (x) => (Array.isArray(x) ? x : []);

// Todos los partidos sin jugar (con los dos jugadores ya conocidos), con su contexto.
export function pendingMatches(jornada) {
  const out = [];
  const addGroups = (field, labelOf) => asArr(jornada[field]).forEach((g, gi) => asArr(g.matches).forEach((m) => {
    if (m.done || m.bye || !m.p1 || !m.p2) return;
    out.push({ m, kind: "group", field, group: labelOf(gi), turn: m.turn || 0, table: m.table || null });
  }));
  addGroups("groups", (gi) => `Grup ${String.fromCharCode(65 + gi)}`);
  addGroups("groupsR2", (gi) => `Nivell ${gi + 1}`);
  asArr(jornada.swissRounds).forEach((r) => {
    let n = 0;
    asArr(r.matches).forEach((m) => {
      if (m.bye) return;
      n++;
      if (m.done || !m.p1 || !m.p2) return;
      out.push({ m, kind: "swiss", round: r.round, turn: r.round, table: n });
    });
  });
  [["bracketGold", "Or"], ["bracketSilver", "Plata"]].forEach(([key, name]) => {
    asArr(jornada[key]?.rounds).forEach((r, ri) => asArr(r.matches).forEach((m) => {
      if (m.done || m.bye || !m.p1 || !m.p2) return;
      out.push({ m, kind: "bracket", field: key, group: name, round: ri + 1, turn: ri + 1, table: null });
    }));
  });
  return out;
}

// Los partidos que se están jugando ahora: el turno más bajo pendiente (grupos), la ronda abierta (suizo) o la ronda más baja (cuadros).
export function nowPlaying(jornada) {
  const pend = pendingMatches(jornada);
  const groups = pend.filter((x) => x.kind === "group");
  if (groups.length) {
    const t = Math.min(...groups.map((x) => x.turn || 9999));
    return groups.filter((x) => (x.turn || 9999) === t).sort((a, b) => (a.table || 0) - (b.table || 0));
  }
  const swiss = pend.filter((x) => x.kind === "swiss");
  if (swiss.length) {
    const r = Math.min(...swiss.map((x) => x.turn));
    return swiss.filter((x) => x.turn === r).sort((a, b) => a.table - b.table);
  }
  const br = pend.filter((x) => x.kind === "bracket");
  if (br.length) {
    const r = Math.min(...br.map((x) => x.turn));
    let n = 0;
    return br.filter((x) => x.turn === r).map((x) => ({ ...x, table: ++n }));
  }
  return [];
}

// Próximo partido (o arbitraje) de un conjunto de jugadores (el jugador y su familia).
export function nextFor(jornada, ids) {
  const set = new Set(ids);
  const pend = pendingMatches(jornada).sort((a, b) => a.turn - b.turn || (a.table || 0) - (b.table || 0));
  const playing = nowPlaying(jornada);
  const nowTurn = playing.length ? playing[0].turn : null;
  const play = pend.find((x) => set.has(x.m.p1) || set.has(x.m.p2));
  const ref = pend.find((x) => x.m.refereeId && set.has(x.m.refereeId) && !(set.has(x.m.p1) || set.has(x.m.p2)));
  return { play: play || null, ref: ref || null, nowTurn, remainingBefore: play && nowTurn != null && play.kind === "group" ? Math.max(0, play.turn - nowTurn) : 0 };
}

// Resultados recientes (para el ticker de la pantalla de TV).
export function recentResults(jornada, limit = 6) {
  const out = [];
  const take = (m) => { if (m.done && !m.bye && m.p1 && m.p2 && m.s1 != null) out.push(m); };
  asArr(jornada.groups).forEach((g) => asArr(g.matches).forEach(take));
  asArr(jornada.groupsR2).forEach((g) => asArr(g.matches).forEach(take));
  asArr(jornada.swissRounds).forEach((r) => asArr(r.matches).forEach(take));
  [jornada.bracketGold, jornada.bracketSilver].forEach((b) => asArr(b?.rounds).forEach((r) => asArr(r.matches).forEach(take)));
  return out.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, limit);
}

// Jornada "en juego" para la pantalla de TV: la más reciente que no está en inscripciones ni cerrada.
export function liveJornada(jornadas) {
  const live = jornadas.filter((j) => !["inscripcio", "tancada"].includes(j.status));
  return live.sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
}
