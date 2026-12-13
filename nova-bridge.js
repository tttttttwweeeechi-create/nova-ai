import dns from "node:dns/promises";
import https from "node:https";
import net from "node:net";
import { createPinnedLookup, isPublicIPv4, isPublicIPv6 } from "./research.js";

export function getNovaKingAsHealthConfig(env = process.env) {
  const raw = String(env.NOVA_KINGAS_HEALTH_URL || "").trim();
  const allowedHost = String(env.NOVA_KINGAS_HEALTH_HOST || "").trim().toLowerCase();
  if (!raw || !allowedHost) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password ||
      url.search || url.hash || url.pathname !== "/health" ||
      host !== allowedHost || net.isIP(host)) return null;
  return Object.freeze({ url, host });
}

function isPublic(address) {
  return net.isIP(address) === 4 ? isPublicIPv4(address) :
    net.isIP(address) === 6 ? isPublicIPv6(address) : false;
}

export async function readKingAsHealth({
  env = process.env,
  lookupImpl = dns.lookup,
  requestImpl = null
} = {}) {
  const config = getNovaKingAsHealthConfig(env);
  if (!config) return { available: false, reason: "diagnostics_not_configured" };
  const records = await lookupImpl(config.host, { all: true, verbatim: true });
  if (!Array.isArray(records) || !records.length || records.some(record => !isPublic(record.address))) {
    throw new Error("KingA/S diagnostics host did not resolve exclusively to public IP addresses.");
  }
  const address = records[0].address;
  const family = net.isIP(address);
  const response = await (requestImpl || pinnedHttpsGet)({
    url: config.url,
    address,
    family
  });
  if (response.status !== 200) throw new Error("KingA/S health endpoint returned HTTP " + response.status + ".");
  let body;
  try { body = JSON.parse(response.body); }
  catch { throw new Error("KingA/S health endpoint returned invalid JSON."); }
  if (body?.status !== "ok") throw new Error("KingA/S health endpoint did not report a healthy status.");
  // Deliberately return only a tiny allowlisted health summary.
  return {
    available: true,
    service: "KingA/S",
    status: "ok",
    checkedAt: new Date().toISOString()
  };
}

function pinnedHttpsGet({ url, address, family }) {
  return new Promise((resolve, reject) => {
    const request = https.request(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      servername: url.hostname,
      lookup: createPinnedLookup(address, family)
    }, response => {
      const chunks = [];
      let size = 0;
      response.on("data", chunk => {
        size += chunk.length;
        if (size > 2048) {
          request.destroy(new Error("KingA/S health response exceeded its size limit."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({
        status: response.statusCode || 0,
        body: Buffer.concat(chunks).toString("utf8")
      }));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.setTimeout(5000, () => request.destroy(new Error("KingA/S health request timed out.")));
    request.end();
  });
}

export function createNovaHandoffPacket({ content, taskId = "", target = "external-ai" } = {}) {
  if (typeof content !== "string" || !content.trim() || content.length > 6000) {
    throw new TypeError("Provide a handoff message between 1 and 6,000 characters.");
  }
  const safeTarget = String(target || "").trim().toLowerCase();
  if (!["external-ai", "chatgpt", "kingas-review"].includes(safeTarget)) {
    throw new TypeError("Choose a supported handoff destination.");
  }
  return Object.freeze({
    protocol: "nova-handoff-v1",
    id: "nova-" + cryptoId(),
    createdAt: new Date().toISOString(),
    source: "NOVA",
    target: safeTarget,
    taskId: String(taskId || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80),
    delivery: "manual-export",
    content: content.trim(),
    note: "This packet has not been delivered. Import or paste it into the destination assistant explicitly."
  });
}

function cryptoId() {
  return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
