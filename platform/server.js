import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 10000);
const renderKey = String(process.env.RENDER_API_KEY || "");
const serviceId = String(process.env.RENDER_SERVICE_ID || "");
const serviceUrl = String(process.env.KINGAS_SERVICE_URL || "https://nova-ai-5dms.onrender.com");
const panelUser = String(process.env.CONTROL_PANEL_USER || "");
const panelPassword = String(process.env.CONTROL_PANEL_PASSWORD || "");

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function unauthorized(res) {
  res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Nova Control", charset="UTF-8"', "Cache-Control": "no-store" });
  res.end("Authentication required");
}
function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(data));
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

  if (!panelUser || !panelPassword || !renderKey || !serviceId) {
    return send(res, 503, { error: "Control backend is not configured. Set the required environment variables." });
  }

  const auth = String(req.headers.authorization || "");
  const match = auth.match(/^Basic\s+(.+)$/i);
  if (!match) return unauthorized(res);
  let decoded = "";
  try { decoded = Buffer.from(match[1], "base64").toString("utf8"); } catch { return unauthorized(res); }
  const split = decoded.indexOf(":");
  if (split < 0 || !safeEqual(decoded.slice(0, split), panelUser) || !safeEqual(decoded.slice(split + 1), panelPassword)) return unauthorized(res);

  if (req.method === "GET" && url.pathname === "/api/overview") {
    try {
      const [service, deploys, health] = await Promise.all([
        renderGet("/services/" + encodeURIComponent(serviceId)),
        renderGet("/services/" + encodeURIComponent(serviceId) + "/deploys?limit=5"),
        healthCheck()
      ]);
      const items = Array.isArray(deploys) ? deploys : [];
      return send(res, 200, {
        service: {
          id: service.id, name: service.name, type: service.type, serviceDetails: service.serviceDetails,
          createdAt: service.createdAt, updatedAt: service.updatedAt, suspended: service.suspended
        },
        deploys: items.map(item => {
          const d = item?.deploy || item;
          return { id: d.id, status: d.status, createdAt: d.createdAt, updatedAt: d.updatedAt,
            commit: d.commit ? { id: d.commit.id, message: d.commit.message } : null,
            trigger: d.trigger, finishedAt: d.finishedAt };
        }),
        health,
        readOnly: true,
        checkedAt: new Date().toISOString()
      });
    } catch (error) {
      return send(res, 502, { error: error.message || "Could not read Render status." });
    }
  }
  if (req.method === "GET" && url.pathname === "/") {
    try {
      const html = await readFile(path.join(root, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      return res.end(html);
    } catch { return send(res, 500, { error: "Dashboard file unavailable." }); }
  }
  return send(res, 404, { error: "Not found" });
});

server.listen(port, "0.0.0.0", () => {
  console.log("Nova Control read-only backend listening on " + port);
});
