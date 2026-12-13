import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 10000);
const renderKey = String(process.env.RENDER_API_KEY || "");
const serviceId = String(process.env.RENDER_SERVICE_ID || "");
const serviceUrl = String(process.env.KINGAS_SERVICE_URL || "https://nova-ai-5dms.onrender.com").replace(/\/$/, "");
const panelUser = String(process.env.CONTROL_PANEL_USER || "");
const panelPassword = String(process.env.CONTROL_PANEL_PASSWORD || "");
const sessionSecret = String(process.env.CONTROL_PANEL_SESSION_SECRET || "");
const sessions = new Map();
const loginAttempts = new Map();

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function send(res, status, data, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers });
  res.end(JSON.stringify(data));
}
function cookieValue(req, name) {
  const raw = String(req.headers.cookie || "");
  const item = raw.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function makeSession() {
  const id = crypto.randomBytes(32).toString("base64url");
  const expires = Date.now() + 8 * 60 * 60 * 1000;
  const payload = id + "." + expires;
  const signature = crypto.createHmac("sha256", sessionSecret).update(payload).digest("base64url");
  sessions.set(id, expires);
  return payload + "." + signature;
}
function validSession(req) {
  const token = cookieValue(req, "__Host-nova_session");
  const [id, expiryText, signature] = token.split(".");
  if (!id || !expiryText || !signature) return false;
  const expires = Number(expiryText);
  if (!Number.isFinite(expires) || expires < Date.now() || sessions.get(id) !== expires) return false;
  const payload = id + "." + expires;
  const expected = crypto.createHmac("sha256", sessionSecret).update(payload).digest("base64url");
  return safeEqual(signature, expected);
}
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 4096) { reject(new Error("Request too large")); req.destroy(); }
    });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}
async function renderGet(apiPath) {
  const response = await fetch("https://api.render.com/v1" + apiPath, {
    headers: { Authorization: "Bearer " + renderKey, Accept: "application/json" },
    signal: AbortSignal.timeout(12000)
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Render API returned " + response.status);
  try { return JSON.parse(body); } catch { throw new Error("Render API returned invalid JSON"); }
}
async function healthCheck() {
  try {
    const response = await fetch(serviceUrl + "/health", { redirect: "manual", signal: AbortSignal.timeout(8000) });
    return { reachable: response.ok, statusCode: response.status, checkedAt: new Date().toISOString() };
  } catch {
    return { reachable: false, statusCode: null, checkedAt: new Date().toISOString() };
  }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/healthz") return send(res, 200, { ok: true, service: "nova-control" });

  if (!panelUser || !panelPassword || !sessionSecret || !renderKey || !serviceId) {
    return send(res, 503, { error: "Control backend is not configured. Set the required environment variables." });
  }

  if (req.method === "POST" && url.pathname === "/api/login") {
    const now = Date.now();
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
    const attempt = loginAttempts.get(ip) || { count: 0, until: now + 10 * 60 * 1000 };
    if (attempt.until < now) { attempt.count = 0; attempt.until = now + 10 * 60 * 1000; }
    if (attempt.count >= 8) return send(res, 429, { error: "Too many login attempts. Wait ten minutes and try again." });
    let body;
    try { body = await parseBody(req); } catch (error) { return send(res, 400, { error: error.message }); }
    if (!safeEqual(body.username || "", panelUser) || !safeEqual(body.password || "", panelPassword)) {
      attempt.count += 1; loginAttempts.set(ip, attempt);
      return send(res, 401, { error: "Incorrect username or password." });
    }
    loginAttempts.delete(ip);
    const token = makeSession();
    return send(res, 200, { authenticated: true }, { "Set-Cookie": "__Host-nova_session=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800" });
  }

  if (req.method === "POST" && url.pathname === "/api/logout") {
    const token = cookieValue(req, "__Host-nova_session");
    const id = token.split(".")[0];
    sessions.delete(id);
    return send(res, 200, { loggedOut: true }, { "Set-Cookie": "__Host-nova_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" });
  }

  if (req.method === "GET" && url.pathname === "/") {
    try {
      const html = await readFile(path.join(root, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
      return res.end(html);
    } catch { return send(res, 500, { error: "Dashboard file unavailable." }); }
  }

  if (!validSession(req)) return send(res, 401, { error: "Sign in to Nova Control." });

  if (req.method === "GET" && url.pathname === "/api/overview") {
    try {
      const [service, deploys, health] = await Promise.all([
        renderGet("/services/" + encodeURIComponent(serviceId)),
        renderGet("/services/" + encodeURIComponent(serviceId) + "/deploys?limit=5"),
        healthCheck()
      ]);
      const items = Array.isArray(deploys) ? deploys : [];
      return send(res, 200, {
        service: { id: service.id, name: service.name, type: service.type, createdAt: service.createdAt, updatedAt: service.updatedAt, suspended: service.suspended },
        deploys: items.map(item => {
          const d = item?.deploy || item;
          return { id: d.id, status: d.status, createdAt: d.createdAt, updatedAt: d.updatedAt,
            commit: d.commit ? { id: d.commit.id, message: d.commit.message } : null,
            trigger: d.trigger, finishedAt: d.finishedAt };
        }),
        health, readOnly: true, checkedAt: new Date().toISOString()
      });
    } catch (error) {
      return send(res, 502, { error: error.message || "Could not read Render status." });
    }
  }
  return send(res, 404, { error: "Not found" });
});

server.listen(port, "0.0.0.0", () => console.log("Nova Control read-only backend listening on " + port));
