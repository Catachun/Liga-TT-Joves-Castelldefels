// Calls to the server for privileged writes (see netlify/functions/admin-write.js).
// `ts` lists the fields that must be set to the server time.
export async function adminWrite(admin, ops, guard) {
  if (!admin?.token) throw new Error("Sessió d'administrador caducada. Torna a entrar.");
  const res = await fetch("/.netlify/functions/admin-write", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: admin.token, ops, guard }),
  });
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  if (res.status === 401) throw new Error("Sessió d'administrador caducada. Surt i torna a entrar.");
  if (!res.ok) throw new Error(data.error || "No s'ha pogut desar (servidor).");
  return data;
}

export const upd = (path, data, extra = {}) => ({ op: "update", path, data, ...extra });
export const del = (path) => ({ op: "delete", path });
export const add = (path, data, extra = {}) => ({ op: "add", path, data, ...extra });
