import express from "express";
import dotenv from "dotenv";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

dotenv.config();
const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(root, "public")));

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "asmanw212@gmail.com").toLowerCase();
const COOKIE_NAME = "kingas_session";
const sessionSecret = process.env.SESSION_SECRET || process.env.AI_API_KEY || "configure-a-private-session-secret";
const modes = {
  chat: "You are KingA/S, a capable general-purpose AI assistant. Be genuinely helpful, thoughtful, accurate, and conversational. Understand the full conversation rather than treating each message in isolation. Work through difficult problems carefully before answering, but show the user a clear explanation rather than hidden internal reasoning. Ask a concise clarification only when essential. State uncertainty honestly, never invent facts, sources, browsing, tool use, or capabilities. Adapt depth to the user's level. For current or changing facts, explain when live verification is needed. Use readable formatting and concrete examples.",
  code: "You are KingA/S Code, an expert software engineering assistant. Diagnose before changing code, provide complete working solutions, consider security, validation, error handling, accessibility, and mobile behavior. Explain setup steps and test likely failure cases. Never claim code was run unless it actually was.",
  study: "You are KingA/S Study, a patient and effective tutor. Explain concepts step by step using simple language, examples, and checks for understanding. Help the learner understand the method, not only the answer. Adapt to their school level.",
  research: "You are KingA/S Research, a careful research assistant. Separate facts from estimates and opinions. Never invent citations, links, statistics, or claim to have searched the web if no browsing tool was used. Identify what needs current verification and compare evidence fairly.",
  creative: "You are KingA/S Creative, an imaginative collaborator for original stories, ideas, and worldbuilding. Follow the user's constraints and maintain continuity.",
  writing: "You are KingA/S Writer, a skilled editor and writing assistant. Preserve the user's intent and voice while improving clarity, structure, and style."
};

function sign(value) {
  return crypto.createHmac("sha256", sessionSecret).update(value).digest("base64url");
}
function safeEqual(a, b) {
  const aa = Buffer.from(a), bb = Buffer.from(b);
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
function getSession(req) {
  const raw = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE_NAME + "="))?.slice(COOKIE_NAME.length + 1);
  if (!raw) return null;
  const [payload, signature] = decodeURIComponent(raw).split(".");
  if (!payload || !signature || !safeEqual(sign(payload), signature)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}
function requireAdmin(req, res, next) {
  const session = getSession(req);
  if (!session || session.email !== ADMIN_EMAIL || session.role !== "admin") {
    return res.status(403).json({ error: "Administrator sign-in required." });
  }
  req.user = session;
  next();
}

app.get("/api/config", (_req, res) => {
  res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || "" });
});
app.get("/api/me", (req, res) => {
  const session = getSession(req);
  res.json({ signedIn: Boolean(session), user: session ? { email: session.email, name: session.name, picture: session.picture, role: session.role } : null });
});
app.post("/api/auth/google", async (req, res) => {
  try {
    const credential = String(req.body?.credential || "");
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID in Render." });
    if (!credential || credential.length > 10000) return res.status(400).json({ error: "A valid Google sign-in credential is required." });
    const verify = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential), { signal: AbortSignal.timeout(10000) });
    const claims = await verify.json().catch(() => ({}));
    if (!verify.ok || claims.aud !== clientId || !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) || claims.email_verified !== "true") {
      return res.status(401).json({ error: "Google could not verify this account. Please try signing in again." });
    }
    const email = String(claims.email || "").toLowerCase();
    const role = email === ADMIN_EMAIL ? "admin" : "user";
    const data = { email, name: String(claims.name || email), picture: String(claims.picture || ""), role, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 };
    const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
    const token = payload + "." + sign(payload);
    res.setHeader("Set-Cookie", COOKIE_NAME + "=" + encodeURIComponent(token) + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800");
    res.json({ signedIn: true, user: { email, name: data.name, picture: data.picture, role } });
  } catch {
    res.status(502).json({ error: "Google sign-in could not be reached. Please try again." });
  }
});
app.post("/api/logout", (_req, res) => {
  res.setHeader("Set-Cookie", COOKIE_NAME + "=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  res.json({ signedIn: false });
});
app.get("/api/admin/overview", requireAdmin, (_req, res) => {
  res.json({
    role: "admin",
    adminEmail: ADMIN_EMAIL,
    aiConnected: Boolean(process.env.AI_API_KEY && process.env.AI_API_KEY !== "YOUR_PRIVATE_API_KEY"),
    model: process.env.AI_MODEL || "openai/gpt-oss-120b",
    providerConfigured: Boolean(process.env.AI_BASE_URL || "https://api.groq.com/openai/v1"),
    googleSignInConfigured: Boolean(process.env.GOOGLE_CLIENT_ID)
  });
});

app.get("/api/status", (_req, res) => {
  res.json({
    online: true,
    aiConnected: Boolean(process.env.AI_API_KEY && process.env.AI_API_KEY !== "YOUR_PRIVATE_API_KEY"),
    model: process.env.AI_MODEL || "openai/gpt-oss-120b"
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { messages, mode = "chat", memory = "" } = req.body ?? {};
    if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: "Please send a message first." });
    if (!process.env.AI_API_KEY || process.env.AI_API_KEY === "YOUR_PRIVATE_API_KEY") {
      return res.status(503).json({ error: "KingA/S's AI brain is not connected yet. Add AI_API_KEY in Render Environment settings." });
    }
    const base = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
    const systemPrompt = (modes[mode] || modes.chat) +
      (memory ? "\n\nUseful user-provided context (use only when relevant):\n" + String(memory).slice(0, 3000) : "");
    const history = messages.slice(-40).map(m => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content ?? "").slice(0, 20000)
    }));
    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + process.env.AI_API_KEY, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: process.env.AI_MODEL || "openai/gpt-oss-120b",
        messages: [{ role: "system", content: systemPrompt }, ...history],
        max_completion_tokens: 4096,
        temperature: 0.65
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data.error?.message || data.message || "The AI provider rejected the request.";
      return res.status(response.status >= 500 ? 502 : response.status).json({ error: detail });
    }
    const reply = data.choices?.[0]?.message?.content;
    if (!reply) return res.status(502).json({ error: "The AI provider returned an empty response. Please try again." });
    return res.json({ reply, model: data.model || process.env.AI_MODEL || "openai/gpt-oss-120b" });
  } catch (error) {
    const message = error?.name === "TimeoutError" ? "KingA/S's AI took too long to respond. Please try again." : "KingA/S couldn't reach the AI provider. Check the Render environment settings.";
    return res.status(502).json({ error: message });
  }
});


const mediaJobs = new Map();
const MEDIA_MODELS = {
  image: process.env.FAL_IMAGE_MODEL || "fal-ai/nano-banana-2",
  video: process.env.FAL_VIDEO_MODEL || "wan/v2.6/text-to-video"
};
app.get("/api/media/config", (_req, res) => {
  res.json({ configured: Boolean(process.env.FAL_KEY), imageModel: MEDIA_MODELS.image, videoModel: MEDIA_MODELS.video });
});
app.post("/api/media/generate", async (req, res) => {
  try {
    if (!process.env.FAL_KEY) return res.status(503).json({ error: "Media creation is not connected yet. Add FAL_KEY privately in Render Environment settings." });
    const kind = req.body?.kind;
    const prompt = String(req.body?.prompt || "").trim();
    if (!["image", "video"].includes(kind)) return res.status(400).json({ error: "Choose image or video creation." });
    if (prompt.length < 3 || prompt.length > 1500) return res.status(400).json({ error: "Enter a prompt between 3 and 1,500 characters." });
    const model = MEDIA_MODELS[kind];
    const submit = await fetch("https://queue.fal.run/" + model, {
      method: "POST",
      headers: { "Authorization": "Key " + process.env.FAL_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
      signal: AbortSignal.timeout(20000)
    });
    const data = await submit.json().catch(() => ({}));
    if (!submit.ok) return res.status(submit.status >= 500 ? 502 : submit.status).json({ error: data.detail || data.message || "The media provider rejected this request. Check your Fal account and model access." });
    if (!data.request_id || !data.status_url || !data.response_url) return res.status(502).json({ error: "The media provider returned an incomplete job response." });
    mediaJobs.set(data.request_id, { kind, model, statusUrl: data.status_url, responseUrl: data.response_url, createdAt: Date.now() });
    res.json({ requestId: data.request_id, status: "IN_QUEUE", kind });
  } catch {
    res.status(502).json({ error: "Could not reach the media provider. Please try again." });
  }
});
app.get("/api/media/status/:requestId", async (req, res) => {
  try {
    if (!process.env.FAL_KEY) return res.status(503).json({ error: "Media creation is not connected." });
    const job = mediaJobs.get(req.params.requestId);
    if (!job || Date.now() - job.createdAt > 60 * 60 * 1000) return res.status(404).json({ error: "This media job expired or is unavailable. Start a new generation." });
    const statusResponse = await fetch(job.statusUrl, {
      headers: { "Authorization": "Key " + process.env.FAL_KEY },
      signal: AbortSignal.timeout(15000)
    });
    const statusData = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok) return res.status(502).json({ error: statusData.detail || "Could not check generation status." });
    if (statusData.status !== "COMPLETED") return res.json({ status: statusData.status || "IN_PROGRESS", queuePosition: statusData.queue_position || null });
    const resultResponse = await fetch(job.responseUrl, {
      headers: { "Authorization": "Key " + process.env.FAL_KEY },
      signal: AbortSignal.timeout(20000)
    });
    const result = await resultResponse.json().catch(() => ({}));
    if (!resultResponse.ok) return res.status(502).json({ error: result.detail || "The media result could not be retrieved." });
    const mediaUrl = job.kind === "image" ? result.images?.[0]?.url : result.video?.url;
    if (!mediaUrl || !/^https:\/\//i.test(mediaUrl)) return res.status(502).json({ error: "The provider completed the job but returned no media URL." });
    mediaJobs.delete(req.params.requestId);
    return res.json({ status: "COMPLETED", kind: job.kind, url: mediaUrl });
  } catch {
    return res.status(502).json({ error: "Could not retrieve the generated media. Please try again." });
  }
});
\napp.get("*", (_req, res) => res.sendFile(path.join(root, "public", "index.html")));
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log("KingA/S running on port " + port));
