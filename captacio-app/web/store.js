// Capa de dades: Firebase (real) o Demo (localStorage). La resta de l'app no sap quina fa servir.
import { firebaseConfig } from "./config.js";
import { idbGet, idbSet } from "./idb.js";

const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
export const DEMO = String(firebaseConfig.apiKey || "").startsWith("PEGA") || new URLSearchParams(location.search).has("demo");
const BASE_KEY = "captacio_base", BASE_VER = "captacio_base_v";
const CHUNK = 250000; // caràcters per document de Firestore (límit real: 1 MB)

const DEMO_EQUIP = { membres: { "demo@local": "David", "lars@demo": "Lars", "queralt@demo": "Queralt", "albert@demo": "Albert", "gonzalo@demo": "Gonzalo" }, admins: ["demo@local"] };
function userFrom(email, displayName) { return { email: String(email || "").toLowerCase(), displayName: displayName || "" }; }
function cacheBase(versio, items) {
  try { localStorage.setItem(BASE_KEY, JSON.stringify(items)); localStorage.setItem(BASE_VER, versio); } catch (_) { /* sense espai: es tornarà a baixar */ }
}
function cachedBase(versio) {
  try { if (localStorage.getItem(BASE_VER) === versio) return JSON.parse(localStorage.getItem(BASE_KEY)); } catch (_) {}
  return null;
}
const nowIso = () => new Date().toISOString();
const PART = 700000; // bytes de la plantilla del dossier per document de Firestore (límit: 1 MB)
const uneix = parts => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; }); return out; };

// ───────────────────────── Firebase ─────────────────────────
async function firebaseStore() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-firestore.js")
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  let db;
  try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch (_) { db = F.getFirestore(app); }
  A.getRedirectResult(auth).catch(() => {});

  return {
    onUser(cb) { A.onAuthStateChanged(auth, u => cb(u ? userFrom(u.email, u.displayName) : null)); },
    async signIn() {
      const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
      try { await A.signInWithPopup(auth, p); }
      catch (e) {
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(e.code)) await A.signInWithRedirect(auth, p);
        else if (e.code !== "auth/popup-closed-by-user") throw e;
      }
    },
    signOut: () => A.signOut(auth),
    async saveEquip(eq) { await F.setDoc(F.doc(db, "config", "equip"), eq); },
    async loadEquip() { // llença permission-denied si el compte no és de l'equip
      const d = await F.getDoc(F.doc(db, "config", "equip"));
      return d.exists() ? d.data() : null;
    },
    async loadBase() {
      const meta = await F.getDoc(F.doc(db, "base", "meta"));
      if (!meta.exists()) return { versio: null, items: [] };
      const { versio, chunks } = meta.data();
      const hit = cachedBase(versio);
      if (hit) return { versio, items: hit };
      let txt = "";
      for (let i = 0; i < chunks; i++) txt += (await F.getDoc(F.doc(db, "base", "c" + i))).data().d;
      const items = JSON.parse(txt);
      cacheBase(versio, items);
      return { versio, items };
    },
    watchSeguiment(cb) {
      return F.onSnapshot(F.collection(db, "seguiment"), s => { const m = {}; s.forEach(d => m[d.id] = d.data()); cb(m); });
    },
    watchExtra(cb) {
      return F.onSnapshot(F.collection(db, "extra"), s => cb(s.docs.map(d => ({ ...d.data(), id: d.id, extra: true }))));
    },
    watchActivitat(cb, n = 150) {
      const q = F.query(F.collection(db, "activitat"), F.orderBy("quan", "desc"), F.limit(n));
      return F.onSnapshot(q, s => cb(s.docs.map(d => ({ ...d.data(), _id: d.id }))));
    },
    async historial(id) {
      const s = await F.getDocs(F.query(F.collection(db, "activitat"), F.where("contacteId", "==", id)));
      return s.docs.map(d => d.data()).sort((a, b) => (b.quan || "").localeCompare(a.quan || ""));
    },
    async save(id, seg, act) {
      const b = F.writeBatch(db);
      b.set(F.doc(db, "seguiment", id), seg, { merge: true });
      if (act) b.set(F.doc(F.collection(db, "activitat")), act);
      await b.commit();
    },
    async addExtra(item) { const r = F.doc(F.collection(db, "extra")); await F.setDoc(r, item); return r.id; },
    // Plantilla del dossier (PDF): base/dossier (info) + base/dossier_0…n (trossos). Només la poden canviar els admins.
    async loadPlantillaInfo() { const d = await F.getDoc(F.doc(db, "base", "dossier")); return d.exists() ? d.data() : null; },
    async loadPlantilla(info) {
      const parts = [];
      for (let i = 0; i < info.parts; i++) parts.push((await F.getDoc(F.doc(db, "base", "dossier_" + i))).data().d.toUint8Array());
      return uneix(parts);
    },
    async savePlantilla(bytes, info, progres) {
      const n = Math.ceil(bytes.length / PART);
      for (let i = 0; i < n; i++) { await F.setDoc(F.doc(db, "base", "dossier_" + i), { d: F.Bytes.fromUint8Array(bytes.slice(i * PART, (i + 1) * PART)) }); progres && progres(i + 1, n); }
      const full = { ...info, parts: n, mida: bytes.length };
      await F.setDoc(F.doc(db, "base", "dossier"), full);
      return full;
    },
    // Cartera de sponsors actuals (col·lecció «cartera»)
    watchCartera(cb) { return F.onSnapshot(F.collection(db, "cartera"), s => cb(s.docs.map(d => ({ ...d.data(), id: d.id }))), e => { console.warn(e); cb(null); }); },
    async saveCartera(id, dades) { await F.setDoc(F.doc(db, "cartera", id), dades, { merge: true }); },
    async addCartera(dades) { const r = F.doc(F.collection(db, "cartera")); await F.setDoc(r, dades); return r.id; },
    async importCartera(llista) { const b = F.writeBatch(db); llista.forEach(x => { const { id, ...d } = x; b.set(id ? F.doc(db, "cartera", id) : F.doc(F.collection(db, "cartera")), d, { merge: true }); }); await b.commit(); },
    // Coordenades dels contactes per al mapa (col·lecció «geo», un document per poble)
    async loadGeo() { const s = await F.getDocs(F.collection(db, "geo")); const m = {}; s.forEach(d => Object.assign(m, d.data().p || {})); return m; },
    async saveGeo(clau, parts) { await F.setDoc(F.doc(db, "geo", clau), { p: parts }, { merge: true }); },
    // Objectius setmanals (config/objectius, només admins) i activitat des d'una data
    async loadObjectius() { const d = await F.getDoc(F.doc(db, "config", "objectius")); return d.exists() ? d.data() : null; },
    async saveObjectius(o) { await F.setDoc(F.doc(db, "config", "objectius"), o); },
    watchDes(iso, cb) { return F.onSnapshot(F.query(F.collection(db, "activitat"), F.where("quan", ">=", iso)), s => cb(s.docs.map(d => d.data())), e => { console.warn(e); cb([]); }); },
    async importSeed(seed, { ambSeguiment }) {
      const txt = JSON.stringify(seed.items);
      const parts = []; for (let i = 0; i < txt.length; i += CHUNK) parts.push(txt.slice(i, i + CHUNK));
      for (let i = 0; i < parts.length; i++) await F.setDoc(F.doc(db, "base", "c" + i), { d: parts[i] });
      if (seed.equip) await F.setDoc(F.doc(db, "config", "equip"), seed.equip);
      await F.setDoc(F.doc(db, "base", "meta"), { versio: seed.versio + "·" + Date.now(), chunks: parts.length, n: seed.items.length, actualitzat: nowIso() });
      if (ambSeguiment) {
        const ents = Object.entries(seed.seguiment || {});
        for (let i = 0; i < ents.length; i += 400) {
          const b = F.writeBatch(db);
          ents.slice(i, i + 400).forEach(([id, v]) => b.set(F.doc(db, "seguiment", id), v, { merge: true }));
          await b.commit();
        }
        const b = F.writeBatch(db);
        (seed.activitat || []).forEach(a => b.set(F.doc(F.collection(db, "activitat")), a));
        await b.commit();
      }
    }
  };
}

// ───────────────────────── Demo (localStorage) ─────────────────────────
function demoStore() {
  const K = { seg: "demo_seg", act: "demo_act", extra: "demo_extra", user: "demo_user" };
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const subs = { seg: [], act: [], extra: [], cartera: [] };
  const emit = k => subs[k].forEach(f => f());
  let userCb = null;
  const me = () => { const e = get(K.user, null); return e ? userFrom(e) : null; };
  return {
    onUser(cb) { userCb = cb; cb(me()); },
    async signIn() { put(K.user, "demo@local"); userCb && userCb(me()); },
    async loadEquip() { return get("demo_equip", null) || DEMO_EQUIP; },
    async saveEquip(eq) { put("demo_equip", eq); },
    async signOut() { localStorage.removeItem(K.user); userCb && userCb(null); },
    async loadBase() {
      const v = localStorage.getItem(BASE_VER);
      if (!v) return { versio: null, items: [] };
      return { versio: v, items: cachedBase(v) || [] };
    },
    watchSeguiment(cb) { const f = () => cb(get(K.seg, {})); subs.seg.push(f); f(); },
    watchExtra(cb) { const f = () => cb(get(K.extra, [])); subs.extra.push(f); f(); },
    watchActivitat(cb, n = 150) { const f = () => cb(get(K.act, []).slice().sort((a, b) => b.quan.localeCompare(a.quan)).slice(0, n)); subs.act.push(f); f(); },
    async historial(id) { return get(K.act, []).filter(a => a.contacteId === id).sort((a, b) => b.quan.localeCompare(a.quan)); },
    async save(id, seg, act) {
      const s = get(K.seg, {}); s[id] = { ...(s[id] || {}), ...seg }; put(K.seg, s); emit("seg");
      if (act) { const a = get(K.act, []); a.push(act); put(K.act, a); emit("act"); }
    },
    async loadPlantillaInfo() { return (await idbGet("demo_plantilla_info").catch(() => null)) || null; },
    async loadPlantilla() { return idbGet("demo_plantilla"); },
    async savePlantilla(bytes, info, progres) { const full = { ...info, parts: 1, mida: bytes.length }; await idbSet("demo_plantilla", bytes); await idbSet("demo_plantilla_info", full); progres && progres(1, 1); return full; },
    async addExtra(item) { const x = get(K.extra, []); const id = "x" + Date.now().toString(36); x.push({ ...item, id, extra: true }); put(K.extra, x); emit("extra"); return id; },
    watchCartera(cb) { const f = () => cb(get("demo_cartera", [])); subs.cartera.push(f); f(); },
    async saveCartera(id, dades) { put("demo_cartera", get("demo_cartera", []).map(x => x.id === id ? { ...x, ...dades } : x)); emit("cartera"); },
    async addCartera(dades) { const id = "c" + Date.now().toString(36); put("demo_cartera", [...get("demo_cartera", []), { ...dades, id }]); emit("cartera"); return id; },
    async importCartera(llista) { const ara = get("demo_cartera", []); llista.forEach((x, i) => { const id = x.id || "c" + Date.now().toString(36) + i; const j = ara.findIndex(y => y.id === id); if (j >= 0) ara[j] = { ...ara[j], ...x, id }; else ara.push({ ...x, id }); }); put("demo_cartera", ara); emit("cartera"); },
    async loadGeo() { return get("demo_geo", {}); },
    async saveGeo(clau, parts) { put("demo_geo", { ...get("demo_geo", {}), ...parts }); },
    async loadObjectius() { return get("demo_objectius", null); },
    async saveObjectius(o) { put("demo_objectius", o); },
    watchDes(iso, cb) { const f = () => cb(get(K.act, []).filter(a => a.quan >= iso)); subs.act.push(f); f(); },
    async importSeed(seed, { ambSeguiment }) {
      cacheBase(seed.versio + "·" + Date.now(), seed.items);
      if (seed.equip) put("demo_equip", { ...seed.equip, membres: { ...seed.equip.membres, "demo@local": "David" }, admins: ["demo@local"] });
      if (ambSeguiment) { put(K.seg, { ...get(K.seg, {}), ...(seed.seguiment || {}) }); put(K.act, [...get(K.act, []), ...(seed.activitat || [])]); emit("seg"); emit("act"); }
    }
  };
}

export async function createStore() { return DEMO ? demoStore() : firebaseStore(); }
