import express from "express";
import dotenv from "dotenv";
import crypto from "node:crypto";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createNovaRouter } from "./nova-routes.js";

dotenv.config();
const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const accessToken = String(process.env.NOVA_ACCESS_TOKEN || "");
const ownerEmail = String(process.env.NOVA_OWNER_EMAIL || "owner@nova.local").trim().toLowerCase();

if (accessToken.length < 32) {
  throw new Error("NOVA_ACCESS_TOKEN must be configured with at least 32 characters.");
}
if (process.env.NOVA_DATABASE_URL &&
    process.env.DATABASE_URL &&
    process.env.NOVA_DATABASE_URL === process.env.DATABASE_URL) {
  throw new Error("NOVA_DATABASE_URL must be a separate database, not KingA/S DATABASE_URL.");
}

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

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "300kb" }));
app.get("/health", (_req, res) => res.json({
  service: "NOVA",
  status: "ready",
  separatedFromKingAS: true,
  memoryConfigured: Boolean(pool),
  modelConfigured: Boolean(process.env.NOVA_AI_BASE_URL && process.env.NOVA_AI_MODEL)
}));
app.get("/", (_req, res) => res.sendFile(path.join(root, "nova-public", "nova.html")));
app.get("/nova.html", (_req, res) => res.sendFile(path.join(root, "nova-public", "nova.html")));
app.use("/api/nova", createNovaRouter({
  requireAuth: requireNovaAuth,
  noGuests,
  pool
}));
app.use("/api", (_req, res) => res.status(404).json({ error: "NOVA API endpoint not found." }));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log("NOVA standalone gateway listening on port " + port);
});
