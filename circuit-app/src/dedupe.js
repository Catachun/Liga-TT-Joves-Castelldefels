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
