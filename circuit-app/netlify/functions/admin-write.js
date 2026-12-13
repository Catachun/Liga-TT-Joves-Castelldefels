// Privileged writes for the organisers. The browser can no longer delete players/jornadas, change a
// jornada's phase or touch ELO directly (Firestore rules block it); it asks this function instead.
// Requires the signed admin token issued by check-pin.
//
// POST { token, ops: [ { op: "add"|"set"|"update"|"delete", path: "players/<id>" | "jornadas" | "jornadas/<id>",
//                        data?: {...}, ts?: ["closedAt"], guard?: { path, field, notEqual } } ] }
const admin = require("firebase-admin");
const { verify } = require("../lib/auth");

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

function getDb() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error("Missing FIREBASE_SERVICE_ACCOUNT");
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
  }
  return admin.firestore();
}

const ID = /^[A-Za-z0-9_.@-]{1,200}$/;
// player fields an organiser (venue) may change when closing a jornada (ELO bookkeeping)
const VENUE_PLAYER_FIELDS = new Set([
  "elo", "peakElo", "played", "wins", "losses", "matchHistory", "opponents", "earnedBadges",
  "refereed", "podiums", "goldTitles", "silverTitles", "founder",
]);

function parsePath(path) {
  const parts = String(path || "").split("/");
  if (parts.length < 1 || parts.length > 2) return null;
  const [col, id] = parts;
  if (col !== "players" && col !== "jornadas") return null;
  if (id !== undefined && !ID.test(id)) return null;
  return { col, id };
}

function allowed(role, op, target) {
  if (role.type === "master") return true;
  if (role.type !== "venue") return false;
  if (op.op !== "update") return false;
  if (target.col === "jornadas") return true;
  // venue: only ELO bookkeeping fields of players
  return Object.keys(op.data || {}).every((k) => VENUE_PLAYER_FIELDS.has(k));
}

function clean(v) {
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = clean(x);
    return o;
  }
  return v;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "Bad request" }); }
  const role = verify(body.token);
  if (!role) return json(401, { error: "Sessió d'administrador caducada o no vàlida" });
  const ops = Array.isArray(body.ops) ? body.ops : [];
  if (!ops.length || ops.length > 450) return json(400, { error: "Bad ops" });

  const db = getDb();
  const FV = admin.firestore.FieldValue;
  const prepared = [];
  for (const op of ops) {
    const t = parsePath(op.path);
    if (!t) return json(400, { error: "Bad path" });
    if (!["add", "set", "update", "delete"].includes(op.op)) return json(400, { error: "Bad op" });
    if (op.op === "add" ? t.id !== undefined : t.id === undefined) return json(400, { error: "Bad path for op" });
    if (!allowed(role, op, t)) return json(403, { error: "No tens permís per a aquesta acció" });
    const data = op.data ? clean(op.data) : undefined;
    for (const k of op.ts || []) { if (data) data[k] = FV.serverTimestamp(); }
    prepared.push({ ...op, t, data });
  }
  const guard = body.guard && parsePath(body.guard.path) ? body.guard : null;

  try {
    const apply = (w, p) => {
      const ref = p.t.id ? db.collection(p.t.col).doc(p.t.id) : db.collection(p.t.col).doc();
      if (p.op === "add") w.set(ref, p.data);
      else if (p.op === "set") w.set(ref, p.data);
      else if (p.op === "update") w.update(ref, p.data);
      else w.delete(ref);
    };
    if (guard) {
      const g = parsePath(guard.path);
      const res = await db.runTransaction(async (tx) => {
        const snap = await tx.get(db.collection(g.col).doc(g.id));
        if (!snap.exists) return { ok: false, reason: "missing" };
        if (snap.get(guard.field) === guard.notEqual) return { ok: false, reason: "guard" };
        prepared.forEach((p) => apply(tx, p));
        return { ok: true };
      });
      return json(200, res);
    }
    const batch = db.batch();
    prepared.forEach((p) => apply(batch, p));
    await batch.commit();
    return json(200, { ok: true });
  } catch (e) {
    return json(500, { error: String(e && e.message || e) });
  }
};
