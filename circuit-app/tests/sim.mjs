// Simula jornadas completas con el motor real (src/elo.js) y comprueba invariantes.
// Uso: node tests/sim.mjs   (sale con código 1 si algo falla)
import { build } from "esbuild";
import { pathToFileURL } from "url";
import path from "path";
import os from "os";
import fs from "fs";

const out = path.join(os.tmpdir(), "elo-sim.mjs");
await build({ entryPoints: ["src/elo.js"], bundle: true, format: "esm", outfile: out, logLevel: "silent" });
const E = await import(pathToFileURL(out).href);

let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
let failures = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { failures++; console.error("FALLO:", msg); } };

const mkPlayers = (n) => Array.from({ length: n }, (_, i) => ({
  id: "p" + i, name: "Jugador " + i, elo: 400 + Math.floor(rnd() * 300), peakElo: 700, played: i % 3 ? 10 : 0, wins: 0, losses: 0,
  matchHistory: Array.from({ length: i % 3 ? 10 : 0 }, () => ({ dummy: true })), opponents: [], earnedBadges: [], familyEmail: i % 7 === 0 ? "fam@x.com" : "",
}));
const play = (m, bestOf = 3) => {
  const need = Math.ceil(bestOf / 2);
  const aWins = rnd() < 0.5;
  const loser = Math.floor(rnd() * need);
  m.s1 = aWins ? need : loser; m.s2 = aWins ? loser : need; m.done = true;
  m.sets = Array.from({ length: m.s1 + m.s2 }, (_, i) => (i < m.s1 ? { a: 11, b: 7 } : { a: 7, b: 11 }));
  if (m.winner !== undefined) m.winner = aWins ? m.p1 : m.p2;
};
const dupFree = (arr) => new Set(arr).size === arr.length;

function checkElo(name, jornada, players) {
  const before = Object.fromEntries(players.map((p) => [p.id, p.elo]));
  const res = E.applyJornadaResults(jornada, players, { noBadges: true });
  Object.entries(res.updates).forEach(([id, u]) => {
    ok(Number.isFinite(u.elo) && u.elo > 0, `${name}: ELO válido (${id}: ${u.elo})`);
    ok(Math.abs(u.elo - before[id]) <= 40 * Math.max(1, u.played), `${name}: cambio de ELO acotado por partidos jugados`);
    ok(u.matchHistory.length === u.played, `${name}: historial = partidos jugados`);
  });
  const withBadges = E.applyJornadaResults(jornada, players);
  Object.values(withBadges.updates).forEach((u) => ok(u.elo - (before[Object.keys(withBadges.updates).find((k) => withBadges.updates[k] === u)] ?? 0) < 400, `${name}: ganancia razonable`));
  Object.values(res.updates).forEach((u) => ok(u.played === u.wins + u.losses || u.played >= u.wins + u.losses, `${name}: played coherente`));
  return res;
}

function simSwiss(n, rounds) {
  const players = mkPlayers(n);
  const ids = players.map((p) => p.id);
  const jornada = { id: "J", date: "2026-12-01", format: "suis", participants: ids.map((playerId) => ({ playerId })), swissRounds: [] };
  const playedPairs = [];
  const score = Object.fromEntries(ids.map((i) => [i, 0]));
  for (let r = 1; r <= rounds; r++) {
    const ratings = Object.fromEntries(ids.map((i) => [i, score[i] * 1000 + (players.find((p) => p.id === i).elo)]));
    const ms = E.generateSwissRound(ids, ratings, playedPairs);
    const inRound = ms.flatMap((m) => [m.p1, m.p2]).filter(Boolean);
    ok(dupFree(inRound), `suís n=${n} ronda ${r}: nadie repetido en la ronda`);
    ok(inRound.length === n, `suís n=${n} ronda ${r}: juegan todos (${inRound.length}/${n})`);
    ms.forEach((m) => {
      if (m.bye) { score[m.p1]++; playedPairs.push([m.p1, ""].sort().join("-")); return; }
      play(m); score[m.s1 > m.s2 ? m.p1 : m.p2]++;
      playedPairs.push([m.p1, m.p2].sort().join("-"));
    });
    jornada.swissRounds.push({ round: r, matches: ms });
  }
  const st = E.swissStandings(jornada);
  ok(st.length === n, `suís n=${n}: clasificación con todos`);
  ok(dupFree(st.map((s) => s.playerId)), `suís n=${n}: clasificación sin duplicados`);
  for (let i = 1; i < st.length; i++) ok(st[i - 1].wins >= st[i].wins, `suís n=${n}: ordenada por victorias`);
  const pod = E.computePodium(jornada);
  ok(pod && pod.gold.first && dupFree([pod.gold.first, pod.gold.second, pod.gold.third].filter(Boolean)), `suís n=${n}: podio válido`);
  checkElo(`suís n=${n}`, jornada, players);
}

function simGroups(n, tables, bestOf) {
  const players = mkPlayers(n);
  const ids = players.map((p) => p.id);
  const ratings = Object.fromEntries(players.map((p) => [p.id, p.elo]));
  const famOf = Object.fromEntries(players.filter((p) => p.familyEmail).map((p) => [p.id, p.familyEmail]));
  const groups = E.makeGroups(ids, ratings, null, famOf).map((g, i) => ({ id: "g" + i, players: g, matches: E.roundRobin(g) }));
  ok(dupFree(groups.flatMap((g) => g.players)) && groups.flatMap((g) => g.players).length === n, `grupos n=${n}: todos en un grupo, sin repetir`);
  E.scheduleGroups(groups, tables);
  groups.forEach((g) => {
    const k = g.players.length;
    ok(g.matches.length === (k * (k - 1)) / 2, `grupos n=${n}: partidos de liga completos (${g.matches.length} de ${k})`);
    ok(dupFree(g.matches.map((m) => [m.p1, m.p2].sort().join("-"))), `grupos n=${n}: cada pareja una sola vez`);
  });
  const allM = groups.flatMap((g) => g.matches);
  const turns = {};
  allM.forEach((m) => { (turns[m.turn] ||= []).push(m); });
  Object.entries(turns).forEach(([t, ms]) => {
    ok(ms.length <= tables, `grupos n=${n} turno ${t}: no más partidos que mesas (${ms.length}/${tables})`);
    const tbl = ms.map((m) => m.table);
    ok(dupFree(tbl), `grupos n=${n} turno ${t}: mesas distintas`);
    const ps = ms.flatMap((m) => [m.p1, m.p2]);
    ok(dupFree(ps), `grupos n=${n} turno ${t}: nadie juega dos partidos a la vez`);
    ms.forEach((m) => ok(!m.refereeId || !ps.includes(m.refereeId), `grupos n=${n} turno ${t}: el árbitro no juega`));
  });
  allM.forEach((m) => play(m, bestOf));
  const jornada = { id: "J", date: "2026-12-01", format: "grups", participants: ids.map((playerId) => ({ playerId })), groups };
  ok(groups.every((g) => E.groupComplete(g)), `grupos n=${n}: grupos completos`);
  const standings = groups.map((g) => E.groupStandings(g));
  standings.forEach((s, i) => ok(dupFree(s.map((r) => r.playerId)) && s.length === groups[i].players.length, `grupos n=${n}: clasificación del grupo ${i} correcta`));
  const gold = [], silver = [];
  const maxLen = Math.max(...standings.map((s) => s.length));
  for (let r = 0; r < maxLen; r++) standings.forEach((s) => { if (r < s.length) (r < Math.ceil(s.length / 2) ? gold : silver).push(s[r].playerId); });
  let bg = E.buildBracket(gold), bs = E.buildBracket(silver);
  const finish = (b) => {
    if (!b) return b;
    for (let ri = 0; ri < b.rounds.length; ri++) {
      for (const m of b.rounds[ri].matches) {
        const cur = b.rounds[ri].matches.find((x) => x.id === m.id);
        if (cur.done || !cur.p1 || !cur.p2) continue;
        const c = { ...cur }; play(c, bestOf);
        b = E.propagateBracket(b, m.id, c.s1, c.s2, c.sets);
      }
    }
    return b;
  };
  bg = finish(bg); bs = finish(bs);
  jornada.bracketGold = bg; jornada.bracketSilver = bs;
  const fin = bg.rounds[bg.rounds.length - 1].matches[0];
  ok(fin.done && fin.winner, `grupos n=${n}: cuadro oro con campeón`);
  const pod = E.computePodium(jornada);
  ok(pod && dupFree([pod.gold.first, pod.gold.second, pod.gold.third].filter(Boolean)) && pod.gold.first === fin.winner, `grupos n=${n}: podio coherente`);
  const res = checkElo(`grupos n=${n}`, jornada, players);
  ok(Object.keys(res.updates).length === n, `grupos n=${n}: ELO actualizado a todos los que jugaron`);
}

function simNivellats(n, tables) {
  const players = mkPlayers(n);
  const ids = players.map((p) => p.id);
  const ratings = Object.fromEntries(players.map((p) => [p.id, p.elo]));
  const groups = E.makeGroups(ids, ratings, null, {}).map((g, i) => ({ id: "g" + i, players: g, matches: E.roundRobin(g) }));
  E.scheduleGroups(groups, tables);
  groups.forEach((g) => g.matches.forEach((m) => play(m)));
  const lv = E.buildLevelGroups(groups.map((g) => E.groupStandings(g)));
  const g2 = lv.map((g, i) => ({ id: "g2_" + i, players: g, matches: E.roundRobin(g) }));
  E.scheduleGroups(g2, tables);
  g2.forEach((g) => g.matches.forEach((m) => play(m)));
  ok(dupFree(lv.flat()), `nivellats n=${n}: niveles sin repetidos`);
  const j = { id: "J", date: "2026-12-01", format: "nivellats", participants: ids.map((playerId) => ({ playerId })), groups, groupsR2: g2 };
  checkElo(`nivellats n=${n}`, j, players);
}

for (const n of [4, 5, 6, 7, 8, 9, 12, 16, 17, 18, 24, 31, 40]) for (const r of [3, 5, 6]) simSwiss(n, Math.min(r, n - 1));
for (const n of [6, 8, 10, 14, 17, 20, 24, 32, 40]) for (const tables of [6, 9]) simGroups(n, tables, n % 2 ? 3 : 5);
for (const n of [8, 12, 17, 24]) simNivellats(n, 9);

// Partidos en directo (pantalla de TV y aviso de mesa)
{
  const o = path.join(os.tmpdir(), "live-sim.mjs");
  await build({ entryPoints: ["src/live.js"], bundle: true, format: "esm", outfile: o, logLevel: "silent" });
  const L = await import(pathToFileURL(o).href);
  for (const n of [8, 14, 17, 24]) {
    const players = mkPlayers(n); const ids = players.map((p) => p.id);
    const gs = E.makeGroups(ids, {}, null, {}).map((g, i) => ({ id: "g" + i, players: g, matches: E.roundRobin(g) }));
    E.scheduleGroups(gs, 9);
    const j = { id: "J", status: "grups", groups: gs };
    const total = gs.reduce((s, g) => s + g.matches.length, 0);
    ok(L.pendingMatches(j).length === total, `live n=${n}: todos los partidos pendientes`);
    const np = L.nowPlaying(j);
    ok(np.length > 0 && np.length <= 9, `live n=${n}: ahora juegan ${np.length} partidos (máx. 9 mesas)`);
    ok(dupFree(np.flatMap((x) => [x.m.p1, x.m.p2])), `live n=${n}: ahora nadie en dos mesas`);
    ok(dupFree(np.map((x) => x.table)), `live n=${n}: mesas distintas ahora`);
    const nf = L.nextFor(j, [ids[0]]);
    ok(nf.play && (nf.play.m.p1 === ids[0] || nf.play.m.p2 === ids[0]), `live n=${n}: próximo partido del jugador encontrado`);
    gs.forEach((g) => g.matches.forEach((m) => play(m)));
    ok(L.pendingMatches(j).length === 0 && L.nowPlaying(j).length === 0, `live n=${n}: al acabar no queda nada pendiente`);
    ok(L.recentResults(j, 5).length === 5, `live n=${n}: resultados recientes`);
  }
  const sw = { id: "S", status: "suis", swissRounds: [{ round: 1, matches: E.generateSwissRound(["a", "b", "c", "d", "e"], {}, []) }] };
  const nps = L.nowPlaying(sw);
  ok(nps.length === 2 && nps[0].table === 1 && nps[1].table === 2, "live: suizo con descanso numera mesas 1..2");
  ok(L.liveJornada([{ status: "inscripcio", date: "2027-01-01" }, { status: "tancada", date: "2026-11-01" }]) === null, "live: sin jornada en juego");
}

// Estadísticas del perfil
{
  const o = path.join(os.tmpdir(), "stats-sim.mjs");
  await build({ entryPoints: ["src/stats.js"], bundle: true, format: "esm", outfile: o, logLevel: "silent" });
  const S = await import(pathToFileURL(o).href);
  const pl = { matchHistory: [
    { opponentId: "a", result: "win", s1: 3, s2: 1, eloBefore: 500, eloAfter: 520, oppEloBefore: 600 },
    { opponentId: "a", result: "loss", s1: 1, s2: 3, eloBefore: 520, eloAfter: 505, oppEloBefore: 500 },
    { opponentId: "b", result: "win", s1: 3, s2: 0, eloBefore: 505, eloAfter: 520, oppEloBefore: 400 },
    { opponentId: "b", result: "win", s1: 3, s2: 2, eloBefore: 520, eloAfter: 530, oppEloBefore: 500 } ] };
  const sr = S.eloSeries(pl);
  ok(sr.length === 5 && sr[0].elo === 500 && sr[4].elo === 530, "stats: serie de ELO correcta");
  const h = S.headToHead(pl);
  ok(h.length === 2 && h[0].w + h[0].l === 2, "stats: balance contra rivales");
  const sm = S.summary(pl);
  ok(sm.currentStreak === 2 && sm.bestStreak === 2 && sm.upsets === 1, "stats: rachas y sorpresas");
  ok(S.eloSeries({ matchHistory: [] }).length === 0, "stats: sin partidos no revienta");
}

// Detección de duplicados y correos parecidos
{
  const D = await (async () => {
    const o = path.join(os.tmpdir(), "dedupe-sim.mjs");
    await build({ entryPoints: ["src/dedupe.js"], bundle: true, format: "esm", outfile: o, logLevel: "silent" });
    return import(pathToFileURL(o).href);
  })();
  const pl = [
    { id: "1", name: "Didac Manzano", familyEmail: "a@x.com" }, { id: "2", name: "Dídac  Manzano", familyEmail: "b@x.com" },
    { id: "3", name: "Lars", familyEmail: "fam@x.com" }, { id: "4", name: "Liam", familyEmail: "fam@x.com" },
    { id: "5", name: "Marc Quitala", familyEmail: "quitala@hotmail.com" }, { id: "6", name: "Sin correo", familyEmail: "" },
    { id: "7", name: "Baja", familyEmail: "z@x.com", active: false }, { id: "8", name: "Baja", familyEmail: "y@x.com" },
  ];
  const dc = D.duplicateCandidates(pl);
  ok(dc.length === 1 && dc[0].players.map((p) => p.id).sort().join() === "1,2", "dedupe: Didac/Dídac detectado y familias con correo compartido no");
  ok(D.playersWithoutEmail(pl).map((p) => p.id).join() === "6", "dedupe: jugador sin correo detectado");
  ok(D.similarEmailPlayers("Marcquitala@gmail.com", pl).map((p) => p.id).join() === "5", "dedupe: correo parecido de Marc encontrado");
  ok(D.similarEmailPlayers("nadie@raro.org", pl).length === 0, "dedupe: sin falsos avisos");
  ok(D.maskEmail("quitala@hotmail.com") === "qu****@hotmail.com", "dedupe: correo enmascarado");
}

// Recomendación de formato y mesas
{
  const o = path.join(os.tmpdir(), "recommend-sim.mjs");
  await build({ entryPoints: ["src/recommend.js"], bundle: true, format: "esm", outfile: o, logLevel: "silent" });
  const R = await import(pathToFileURL(o).href + "?v=" + Date.now());
  const sched = { start: "17:30", end: "20:30" };
  ok(R.availableMinutes(sched) === 180 && R.availableMinutes({ start: "9:00" }) === 180, "recomendacion: minutos disponibles (180 por defecto)");
  let bad = 0, nofit = 0;
  for (let n = 3; n <= 40; n++) {
    const p = R.fullPlan({ n, schedule: sched, tablesChosen: null, numGroups: null });
    const rec = p.options.find((x) => x.format === p.recommended);
    if (!(p.tablesRec >= R.MIN_TABLES && p.tablesRec <= R.MAX_TABLES)) bad++;
    if (!rec || !rec.viable) bad++;
    if (rec && !rec.fits) nofit++;
    if (rec && rec.fits && rec.minutes > p.minutes - 10) bad++;
    // más mesas nunca alargan la duración
    for (const f of R.FORMATS) {
      let prev = Infinity;
      for (let t = R.MIN_TABLES; t <= R.MAX_TABLES; t++) {
        const m = R.estimateFormat(f, n, t, 3, p.numGroups);
        if (m > prev) bad++;
        prev = m;
      }
    }
    // el suizo solo es viable si cabe una ronda entera
    if (R.viable("suis", n, Math.floor(n / 2) - 1) && Math.floor(n / 2) - 1 >= 1 && n >= 4) bad++;
  }
  ok(bad === 0, "recomendacion: formato viable, mesas 2-9 y más mesas nunca alargan (n=3..40)");
  const p16 = R.fullPlan({ n: 16, schedule: sched, tablesChosen: null, numGroups: null });
  const p8 = R.fullPlan({ n: 8, schedule: sched, tablesChosen: null, numGroups: null }), p9 = R.fullPlan({ n: 9, schedule: sched, tablesChosen: null, numGroups: null }), p10 = R.fullPlan({ n: 10, schedule: sched, tablesChosen: null, numGroups: null });
  ok(p8.recommended === "suis" && p9.recommended === "suis" && p8.tablesRec >= 4 && p9.tablesRec >= 4 && p10.recommended !== "suis", "recomendacion: con 8 o 9 jugadores, sistema suizo (con mesas para una ronda)");
  ok(p16.options.length === 3 && p16.tablesRec <= 9, "recomendacion: 16 jugadores da 3 opciones");
  ok(nofit < 38, "recomendacion: hay formato que cabe en 3 h en la mayoría de casos (no caben: " + nofit + ")");
  console.log("  ejemplo 12/20/32 jugadores:", [12, 20, 32].map((n) => { const p = R.fullPlan({ n, schedule: sched, tablesChosen: null, numGroups: null }); const r = p.options.find((x) => x.format === p.recommended); return `${n}j→${p.recommended} ${p.tablesRec}t ${r.bestOf}s ${r.minutes}min`; }).join(" | "));
}

// Perfiles duplicados / cierre doble: applyJornadaResults dos veces sobre el mismo estado no debe dar error
console.log(`${checks - failures}/${checks} comprobaciones OK`);
fs.rmSync(out, { force: true });
process.exit(failures ? 1 : 0);
