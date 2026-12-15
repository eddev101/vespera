const crypto = require("node:crypto");

const cors = (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", process.env.VESPERA_ORIGIN || "https://eddev101.github.io");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
};
const json = (res, status, body) => res.status(status).json(body);
const digest = value => crypto.createHash("sha256").update(value).digest("hex");
const token = () => crypto.randomBytes(32).toString("base64url");
const code = () => String(crypto.randomInt(0, 10000000000)).padStart(10, "0");
const supa = () => {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("sync_not_configured");
  return { url: url.replace(/\/$/, ""), key };
};
async function db(path, method = "GET", body) {
  const { url, key } = supa();
  const r = await fetch(url + "/rest/v1/" + path, { method, headers: {
    apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json",
    Prefer: method === "POST" ? "return=representation" : "return=minimal"
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  if (!r.ok) throw new Error("database_error_" + r.status);
  return raw ? JSON.parse(raw) : null;
}
async function owned(req) {
  const h = req.headers.authorization || "", t = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (t.length < 32) return null;
  const rows = await db("vespera_sync_devices?token_hash=eq." + encodeURIComponent(digest(t)) + "&select=sync_id");
  if (!rows?.[0]) return null;
  const vault = await db("vespera_sync?id=eq." + encodeURIComponent(rows[0].sync_id) + "&select=id,data");
  return vault?.[0] ? { id: vault[0].id, data: vault[0].data || {} } : null;
}
module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    const action = req.query.action || "";
    if (action === "create" && req.method === "POST") {
      const t = token(), pairing = code(), id = crypto.randomUUID();
      await db("vespera_sync", "POST", { id, pair_code_hash: digest(pairing), pair_expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(), data: {} });
      await db("vespera_sync_devices", "POST", { sync_id: id, token_hash: digest(t) });
      return json(res, 200, { token: t, pairingCode: pairing });
    }
    if (action === "pair" && req.method === "POST") {
      const pairing = String(req.body?.code || "").replace(/\D/g, "");
      if (!/^\d{10}$/.test(pairing)) return json(res, 400, { error: "invalid_pairing_code" });
      const t = token(), { url, key } = supa();
      const r = await fetch(url + "/rest/v1/rpc/vespera_pair_device", { method: "POST", headers: {
        apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json"
      }, body: JSON.stringify({ p_code_hash: digest(pairing), p_token_hash: digest(t) }) });
      const result = await r.json().catch(() => null);
      if (!r.ok) throw new Error("database_error_" + r.status);
      if (!result) return json(res, 404, { error: "pairing_code_expired_or_used" });
      return json(res, 200, { token: t });
    }
    const device = await owned(req);
    if (!device) return json(res, 401, { error: "device_not_paired" });
    if (action === "data" && req.method === "GET") return json(res, 200, { data: device.data });
    if (action === "data" && req.method === "PUT") {
      const data = req.body?.data;
      if (!data || typeof data !== "object" || Array.isArray(data) || JSON.stringify(data).length > 900000)
        return json(res, 400, { error: "invalid_sync_data" });
      await db("vespera_sync?id=eq." + encodeURIComponent(device.id), "PATCH", { data, updated_at: new Date().toISOString() });
      return json(res, 200, { ok: true });
    }
    if (action === "pair-code" && req.method === "POST") {
      const pairing = code();
      await db("vespera_sync?id=eq." + encodeURIComponent(device.id), "PATCH", { pair_code_hash: digest(pairing), pair_expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() });
      return json(res, 200, { pairingCode: pairing });
    }
    if (action === "disconnect" && req.method === "POST") {
      const h = req.headers.authorization.slice(7);
      await db("vespera_sync_devices?token_hash=eq." + encodeURIComponent(digest(h)), "DELETE");
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: "not_found" });
  } catch (e) {
    const configured = e.message === "sync_not_configured";
    return json(res, configured ? 503 : 500, { error: configured ? e.message : "sync_service_error" });
  }
};
