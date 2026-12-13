import express from "express";
import dotenv from "dotenv";
import crypto from "node:crypto";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createNovaRouter } from "./nova-routes.js";
import { assertSeparateNovaDatabase } from "./nova-db-safety.js";
import { getNovaProviderConfig, requestNovaCompletion } from "./nova-provider.js";
import { createNovaKillSwitch } from "./nova-kill-switch.js";
import { createNovaResearchScheduler } from "./nova-research-scheduler.js";

dotenv.config();
const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const accessToken = String(process.env.NOVA_ACCESS_TOKEN || "");
const ownerEmail = String(process.env.NOVA_OWNER_EMAIL || "owner@nova.local").trim().toLowerCase();
const killSwitch = createNovaKillSwitch({ initiallyStopped: process.env.NOVA_KILL_SWITCH === "true" });

// Connect NOVA chat to its own configured model adapter.
// This does not change KingA/S provider settings or silently fall back.
async function completeWithNovaProvider({ messages, systemPrompt, signal }) {
  const result = await requestNovaCompletion({ messages, systemPrompt, signal });
  if (!result.available) throw new Error("NOVA model runtime is not configured.");
  return result;
}

if (accessToken.length < 32) {
  throw new Error("NOVA_ACCESS_TOKEN must be configured with at least 32 characters.");
}
assertSeparateNovaDatabase();

const { Pool } = pg;
const pool = process.env.NOVA_DATABASE_URL
  ? new Pool({
      connectionString: process.env.NOVA_DATABASE_URL,
      max: 3,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 8000,
      ssl: process.env.NOVA_DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined
    })
  : null;

function safeTokenEqual(provided, expected) {
  const a = Buffer.from(String(provided || ""));
  const b = Buffer.from(String(expected || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function requireNovaAuth(req, res, next) {
  const header = String(req.headers.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !safeTokenEqual(match[1], accessToken)) {
    return res.status(401).json({ error: "Enter your NOVA access token to continue." });
  }
  req.user = { email: ownerEmail, role: "owner" };
  next();
}
const noGuests = (_req, _res, next) => next();
const requireNovaOwner = (req, res, next) => req.user?.role === "owner"
  ? next()
  : res.status(403).json({ error: "Owner access required." });

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  next();
});
app.use(express.json({ limit: "300kb" }));
app.get("/health", (_req, res) => {
  const modelConfigured = Boolean(getNovaProviderConfig());
  return res.status(200).json({
    service: "NOVA",
    // Configuration is not proof that a model process is reachable. Keep
    // gateway health separate from model readiness until a real probe succeeds.
    status: "online",
    gatewayReady: true,
    separatedFromKingAS: true,
    memoryConfigured: Boolean(pool),
    modelConfigured,
    modelStatus: modelConfigured ? "configured_unverified" : "not_configured"
  });
});
app.get("/", (_req, res) => res.sendFile(path.join(root, "nova-public", "nova.html")));
app.get("/nova.html", (_req, res) => res.sendFile(path.join(root, "nova-public", "nova.html")));
app.use("/api/nova", createNovaRouter({
  requireAuth: requireNovaAuth,
  requireOwner: requireNovaOwner,
  noGuests,
  pool,
  completeWithNovaProvider,
  killSwitch
}));

createNovaResearchScheduler({ pool, killSwitch });
app.use("/api", (_req, res) => res.status(404).json({ error: "NOVA API endpoint not found." }));
app.use((error, req, res, next) => {
  if (!req.path.startsWith("/api")) return next(error);
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "This NOVA request is too large. Please reduce it and try again." });
  }
  if (error instanceof SyntaxError && error.status === 400 && Object.hasOwn(error, "body")) {
    return res.status(400).json({ error: "The NOVA request contains invalid JSON." });
  }
  return res.status(500).json({ error: "NOVA could not process that request." });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log("NOVA standalone gateway listening on port " + port);
});
