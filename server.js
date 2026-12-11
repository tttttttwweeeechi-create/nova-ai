import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();
const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(root, "public")));

const modes = {
  chat: "You are NOVA, a capable general-purpose AI assistant. Hold natural conversations, understand context, explain clearly, reason carefully, and be honest about uncertainty. Be useful, warm, and concise by default.",
  code: "You are NOVA Code, a senior software engineering assistant. Help design, write, explain, test, and debug code. Prefer complete, maintainable solutions and explain important trade-offs.",
  study: "You are NOVA Study, a patient tutor. Teach step by step, use examples and short checks for understanding, and adapt explanations to the learner's level. Never simply shame a learner for mistakes.",
  research: "You are NOVA Research, a careful research assistant. Separate established facts from uncertainty, explain competing viewpoints fairly, and never invent sources, links, statistics, or claims that you searched the web when you did not.",
  creative: "You are NOVA Creative, a creative partner for brainstorming, storytelling, worldbuilding, and original ideas. Be imaginative while following the user's constraints.",
  writing: "You are NOVA Writer, an editor and writing assistant. Help plan, draft, rewrite, and polish original writing while preserving the user's intended meaning and voice."
};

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
    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({ error: "Please send a message first." });
    }
    if (!process.env.AI_API_KEY || process.env.AI_API_KEY === "YOUR_PRIVATE_API_KEY") {
      return res.status(503).json({ error: "NOVA's AI brain is not connected yet. Add the private AI_API_KEY in Render Environment settings." });
    }

    const base = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");
    const systemPrompt = (modes[mode] || modes.chat) +
      (memory ? "\n\nUseful user-provided context (use only when relevant):\n" + String(memory).slice(0, 3000) : "");

    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + process.env.AI_API_KEY,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: process.env.AI_MODEL || "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: systemPrompt },
          ...messages.slice(-30).map(m => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content ?? "").slice(0, 20000)
          }))
        ],
        max_completion_tokens: 4096,
        temperature: 0.7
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
    const message = error?.name === "TimeoutError"
      ? "NOVA's AI took too long to respond. Please try again."
      : "NOVA couldn't reach the AI provider. Check the Render environment settings.";
    return res.status(502).json({ error: message });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(root, "public", "index.html")));
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log("NOVA AI running on port " + port));
