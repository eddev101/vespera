const crypto = require("node:crypto");

const cors = (req, res) => {
  const origin = process.env.VESPERA_ORIGIN || "https://eddev101.github.io";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
};
const json = (res, status, body) => res.status(status).json(body);
const digest = value => crypto.createHash("sha256").update(value).digest("hex");
const token = () => crypto.randomBytes(32).toString("base64url");
const code = () => String(crypto.randomInt(0, 100000000)).padStart(8, "0");
const supa = () => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("sync_not_configured");
  return { url: url.replace(/\/$/, ""), key };
};
async function db(path, method = "GET", body) {
  const { url, key } = supa();
  const r = await fetch(url + "/rest/v1/" + path, {
    method,
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json",
      Prefer: method === "POST" ? "return=representation" : "return=minimal" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await r.text();
  if (!r.ok) throw new Error("database_error_" + r.status);
  return raw ? JSON.parse(raw) : null;
}
function bearer(req) {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}
async function owned(req) {
  const t = bearer(req);
  if (!t || t.length < 32) return null;
  const rows = await db("vespera_sync?token_hash=eq." + encodeURIComponent(digest(t)) + "&select=id,data");
  return rows && rows[0] ? { ...rows[0], token: t } : null;
}
module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    const action = req.query.action || "";
    if (action === "create" && req.method === "POST") {
      const t = token(), pairing = code(), id = crypto.randomUUID();
      await db("vespera_sync", "POST", { id, token_hash: digest(t), pair_code_hash: digest(pairing), data: {} });
      return json(res, 200, { token: t, pairingCode: pairing });
    }
    if (action === "pair" && req.method === "POST") {
      const pairing = String(req.body?.code || "").replace(/\D/g, "");
      if (!/^\d{8}$/.test(pairing)) return json(res, 400, { error: "invalid_pairing_code" });
      const t = token();
      const { url, key } = supa();
      const r = await fetch(url + "/rest/v1/rpc/vespera_pair_device", {
        method: "POST",
        headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ p_code_hash: digest(pairing), p_token_hash: digest(t) })
      });
      const result = await r.json().catch(() => null);
      if (!r.ok) throw new Error("database_error_" + r.status);
      if (!result) return json(res, 404, { error: "pairing_code_expired_or_used" });
      return json(res, 200, { token: t });
    }
    const device = await owned(req);
    if (!device) return json(res, 401, { error: "device_not_paired" });
    if (action === "data" && req.method === "GET") return json(res, 200, { data: device.data || {} });
    if (action === "data" && req.method === "PUT") {
      const data = req.body?.data;
      if (!data || typeof data !== "object" || Array.isArray(data) || JSON.stringify(data).length > 900000)
        return json(res, 400, { error: "invalid_sync_data" });
      await db("vespera_sync?id=eq." + encodeURIComponent(device.id), "PATCH", { data, updated_at: new Date().toISOString() });
      return json(res, 200, { ok: true });
    }
    if (action === "pair-code" && req.method === "POST") {
      const pairing = code();
      await db("vespera_sync?id=eq." + encodeURIComponent(device.id), "PATCH", { pair_code_hash: digest(pairing) });
      return json(res, 200, { pairingCode: pairing });
    }
    if (action === "disconnect" && req.method === "POST") {
      await db("vespera_sync?id=eq." + encodeURIComponent(device.id), "PATCH", { token_hash: null });
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: "not_found" });
  } catch (e) {
    const message = e.message === "sync_not_configured" ? e.message : "sync_service_error";
    return json(res, message === "sync_not_configured" ? 503 : 500, { error: message });
  }
};
