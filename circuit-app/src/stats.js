// Estadísticas del perfil a partir de matchHistory. Funciones puras (se prueban en tests/).

export function eloSeries(player, start = 500) {
  const hist = player.matchHistory || [];
  if (!hist.length) return [];
  const pts = [{ elo: hist[0].eloBefore ?? start, date: hist[0].date || null }];
  hist.forEach((m) => pts.push({ elo: m.eloAfter ?? pts[pts.length - 1].elo, date: m.date || null }));
  return pts;
}

export function headToHead(player) {
  const map = {};
  (player.matchHistory || []).forEach((m) => {
    if (!m.opponentId) return;
    const r = (map[m.opponentId] ||= { oppId: m.opponentId, w: 0, l: 0, setsFor: 0, setsAgainst: 0 });
    if (m.result === "win") r.w++; else r.l++;
    r.setsFor += m.s1 || 0; r.setsAgainst += m.s2 || 0;
  });
  return Object.values(map).sort((a, b) => (b.w + b.l) - (a.w + a.l) || b.w - a.w);
}

export function summary(player) {
  const hist = player.matchHistory || [];
  let streak = 0, best = 0, cur = 0;
  hist.forEach((m) => { if (m.result === "win") { cur++; best = Math.max(best, cur); } else cur = 0; });
  for (let i = hist.length - 1; i >= 0 && hist[i].result === "win"; i--) streak++;
  const upsets = hist.filter((m) => m.result === "win" && m.oppEloBefore != null && m.eloBefore != null && m.oppEloBefore > m.eloBefore + 50).length;
  return { currentStreak: streak, bestStreak: best, upsets };
}
