import express from "express";
import { rateLimit } from "express-rate-limit";
import { buildNovaSystemPrompt, createNovaProfile } from "./nova-core.js";
import { getNovaProviderConfig, requestNovaCompletion } from "./nova-provider.js";

export function createNovaRouter({ requireAuth, noGuests }) {
  const router = express.Router();
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    keyGenerator: req => "nova:" + String(req.user?.email || "unknown").toLowerCase(),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({
      error: "NOVA is receiving too many requests. Please try again shortly."
    })
  });

  router.post("/chat", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const raw = req.body?.messages;
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 16) {
      return res.status(400).json({ error: "Send between 1 and 16 conversation messages." });
    }
    let messages;
    try {
      messages = raw.map(message => {
        if (!message || !["user", "assistant"].includes(message.role) ||
            typeof message.content !== "string" || !message.content.trim() ||
            message.content.length > 4000) {
          throw new TypeError("Each message must have a valid role and text under 4,000 characters.");
        }
        return { role: message.role, content: message.content.trim() };
      });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    while (messages.length && messages[0].role !== "user") messages.shift();
    if (!messages.length) return res.status(400).json({ error: "Start with a user message." });

    try {
      const config = getNovaProviderConfig();
      if (!config) return res.status(503).json({
        available: false,
        error: "NOVA's independent AI provider has not been configured yet."
      });
      const profile = createNovaProfile();
      const systemPrompt = buildNovaSystemPrompt({ profile });
      const result = await requestNovaCompletion({
        config,
        messages: messages.slice(-12),
        systemPrompt,
        signal: AbortSignal.timeout(60000)
      });
      return res.json({
        available: true,
        name: "NOVA",
        model: result.model,
        reply: result.content
      });
    } catch (error) {
      const status = error?.name === "TimeoutError" ? 504 : 502;
      return res.status(status).json({
        available: false,
        error: status === 504
          ? "NOVA's reply took too long. Please try again."
          : "NOVA could not reach its AI provider. Please try again."
      });
    }
  });

  return router;
}
