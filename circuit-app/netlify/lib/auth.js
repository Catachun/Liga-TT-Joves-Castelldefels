// Signed, short-lived admin sessions. The token is issued by check-pin (after the PIN is verified)
// and verified by admin-write. The signing key is derived from secrets that only exist on the server.
const crypto = require("crypto");

const TTL_MS = 12 * 60 * 60 * 1000; // 12 h

function secret() {
  const base = (process.env.ADMIN_PIN_MASTER || "") + "|" + (process.env.FIREBASE_SERVICE_ACCOUNT || "");
  if (base.length < 20) return null;
  return crypto.createHash("sha256").update("ttj-admin-v1|" + base).digest();
}

function b64(s) { return Buffer.from(s).toString("base64url"); }

function sign(payload) {
  const key = secret();
  if (!key) return null;
  const body = b64(JSON.stringify({ ...payload, exp: Date.now() + TTL_MS }));
  const mac = crypto.createHmac("sha256", key).update(body).digest("base64url");
  return body + "." + mac;
}

function verify(token) {
  const key = secret();
  if (!key || typeof token !== "string" || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const good = crypto.createHmac("sha256", key).update(body).digest("base64url");
  const a = Buffer.from(mac), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!p.exp || p.exp < Date.now()) return null;
    return p; // { type, venueKey?, exp }
  } catch {
    return null;
  }
}

module.exports = { sign, verify };
