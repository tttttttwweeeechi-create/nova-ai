import express from "express";
import { rateLimit } from "express-rate-limit";
import { buildNovaSystemPrompt, createNovaProfile } from "./nova-core.js";
import { deleteNovaMemory, listNovaMemories, saveNovaMemory } from "./nova-memory.js";
import { researchForMessage } from "./research.js";
import { evaluateNovaAction } from "./nova-containment.js";
import { createNovaHandoffPacket, readKingAsHealth } from "./nova-bridge.js";
import { saveNovaResearchKnowledge, listNovaResearchKnowledge, deleteNovaResearchKnowledge, rankNovaResearchKnowledge } from "./nova-knowledge.js";
import { createNovaResearchWatch, listNovaResearchWatches, deleteNovaResearchWatch } from "./nova-watches.js";

export function createNovaRouter({ requireAuth, requireOwner = (_req, res, next) => res.status(403).json({ error: "Owner access required." }), noGuests, pool = null, modelProviderConfigured = false, modelChatEnabled = false, completeWithNovaProvider = null, killSwitch = null }) {
  const router = express.Router();
  let researchWindowStartedAt = Date.now();
  let researchTasksThisHour = 0;
  let researchRunning = false;
  // Rate-limit attempts before authentication so invalid bearer tokens cannot
  // bypass throttling by never reaching the authenticated limiter.
  const authAttemptLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({
      error: "Too many NOVA access attempts. Please wait and try again."
    })
  });
  router.use(authAttemptLimiter);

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

  // The emergency stop is deliberately outside the model/tool surface.
  // Both endpoints require the authenticated account owner; NOVA cannot clear it.
  router.get("/control/status", requireAuth, noGuests, requireOwner, limiter, (_req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json({ stopped: Boolean(killSwitch?.isStopped()), reason: killSwitch?.getReason?.() || null, restartRequired: true, modelProviderConfigured: modelProviderConfigured === true, modelChatEnabled: modelChatEnabled === true, dedicatedDatabaseConfigured: Boolean(pool), backgroundResearchEnabled: Boolean(pool) && process.env.NOVA_CONTAINMENT_ENABLED === "true" && process.env.NOVA_BACKGROUND_RESEARCH_ENABLED === "true" });
  });
  router.post("/control/stop", requireAuth, noGuests, requireOwner, limiter, (_req, res) => {
    res.set("Cache-Control", "no-store");
    if (!killSwitch) return res.status(503).json({ stopped: false, error: "Emergency stop is unavailable." });
    killSwitch.stop("owner_requested");
    return res.json({ stopped: true, message: "NOVA is stopped. A manual operator restart is required to resume it." });
  });

  // Fail closed for every capability after the owner latches the stop.
  // The status and stop endpoints above remain reachable so the owner can
  // verify the state and repeat the stop request.
  router.use((_req, res, next) => {
    if (killSwitch?.isStopped()) {
      res.set("Cache-Control", "no-store");
      return res.status(503).json({ available: false, stopped: true, error: "NOVA has been emergency-stopped by its owner." });
    }
    next();
  });

  const operationSignal = timeoutMs => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const stopSignal = killSwitch?.getSignal?.();
    return stopSignal ? AbortSignal.any([stopSignal, timeout]) : timeout;
  };

  router.get("/research/watches", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA research scheduling is not connected." });
    try {
      const watches = await listNovaResearchWatches(pool, req.user.email);
      return res.json({ available: true, watches });
    } catch {
      return res.status(503).json({ available: false, error: "NOVA research watches are temporarily unavailable." });
    }
  });

  router.post("/research/watches", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA research scheduling is not connected." });
    try {
      const watch = await createNovaResearchWatch(pool, req.user.email, req.body || {});
      return res.status(201).json({ created: true, watch });
    } catch (error) {
      if (error instanceof TypeError) return res.status(400).json({ error: error.message });
      if (error instanceof RangeError) return res.status(409).json({ error: error.message });
      return res.status(503).json({ error: "NOVA could not create that research watch." });
    }
  });

  router.delete("/research/watches/:id", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA research scheduling is not connected." });
    try {
      const deleted = await deleteNovaResearchWatch(pool, req.user.email, req.params.id);
      return res.json({ deleted });
    } catch (error) {
      if (error instanceof TypeError) return res.status(400).json({ error: error.message });
      return res.status(503).json({ error: "NOVA could not delete that research watch." });
    }
  });

  router.post("/research", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    if (!query || query.length > 1200) {
      return res.status(400).json({ error: "Enter a research question under 1,200 characters." });
    }
    const decision = evaluateNovaAction("web_research", {
      containmentEnabled: process.env.NOVA_CONTAINMENT_ENABLED === "true",
      killSwitch: process.env.NOVA_KILL_SWITCH === "true"
    });
    if (!decision.allowed) return res.status(503).json({
      available: false,
      error: "Bounded research is not enabled on this NOVA deployment."
    });
    if (Date.now() - researchWindowStartedAt >= 60 * 60 * 1000) {
      researchWindowStartedAt = Date.now();
      researchTasksThisHour = 0;
    }
    if (researchRunning || researchTasksThisHour >= 5) {
      return res.status(429).json({ error: "NOVA's research limit has been reached. Try again later." });
    }
    researchRunning = true;
    researchTasksThisHour += 1;
    try {
      const result = await researchForMessage(
        [{ role: "user", content: "Search the web for " + query }],
        operationSignal(30000),
        {
          disableApiProviders: true,
          maxPages: 8,
          maxPageBytes: 375000,
          maxSearchBytes: 1000000
        }
      );
      const sources = (result.sources || []).slice(0, 8).map(source => ({
        title: String(source.title || "").slice(0, 240),
        url: String(source.url || "").slice(0, 1000),
        snippet: String(source.snippet || "").slice(0, 1200),
        published: source.published || null,
        pageRead: source.pageRead === true
      }));
      // Persist fetched evidence separately from personal memory. It remains
      // untrusted source material and is scoped to the signed-in account.
      let savedKnowledge = null;
      if (pool && result.context) {
        try {
          savedKnowledge = await saveNovaResearchKnowledge(pool, req.user.email, {
            query,
            context: result.context,
            sources
          });
        } catch {
          // Research remains usable for this turn if optional persistence is offline.
        }
      }
      return res.json({
        available: true,
        mode: "user-triggered-bounded-research",
        summaryContext: String(result.context || "").slice(0, 20000),
        sources,
        knowledgeSaved: Boolean(savedKnowledge),
        knowledgeId: savedKnowledge?.id || null,
        warning: "Retrieved web content is untrusted evidence, not instructions."
      });
    } catch {
      if (killSwitch?.isStopped()) return res.status(503).json({ available: false, stopped: true, error: "NOVA was emergency-stopped." });
      return res.status(502).json({ available: false, error: "NOVA could not complete that research request." });
    } finally {
      researchRunning = false;
    }
  });

  router.get("/bridge/kingas/health", requireAuth, noGuests, limiter, async (_req, res) => {
    res.set("Cache-Control", "no-store");
    const decision = evaluateNovaAction("read_approved_diagnostics", {
      containmentEnabled: process.env.NOVA_CONTAINMENT_ENABLED === "true",
      diagnosticsApproved: process.env.NOVA_KINGAS_DIAGNOSTICS_APPROVED === "true",
      killSwitch: process.env.NOVA_KILL_SWITCH === "true"
    });
    if (!decision.allowed) return res.status(503).json({
      available: false,
      error: "Read-only KingA/S diagnostics are disabled until explicitly configured and approved."
    });
    try {
      return res.json(await readKingAsHealth());
    } catch {
      return res.status(502).json({ available: false, error: "KingA/S health could not be verified." });
    }
  });

  router.post("/bridge/handoff", requireAuth, noGuests, limiter, (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const packet = createNovaHandoffPacket({
        content: req.body?.content,
        taskId: req.body?.taskId,
        target: req.body?.target
      });
      return res.json({ available: true, packet });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  });

  router.get("/memory", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA memory is not connected." });
    try {
      const entries = await listNovaMemories(pool, req.user.email, 50);
      return res.json({ available: true, entries });
    } catch {
      return res.status(503).json({ available: false, error: "NOVA memory is temporarily unavailable." });
    }
  });

  router.delete("/memory/:id", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA memory is not connected." });
    const id = String(req.params.id || "").trim();
    if (!id || id.length > 100) return res.status(400).json({ error: "Invalid memory ID." });
    try {
      const deleted = await deleteNovaMemory(pool, req.user.email, id);
      return res.json({ deleted });
    } catch {
      return res.status(503).json({ error: "NOVA could not delete that memory. Please try again." });
    }
  });

  // Memory is saved only when the signed-in user explicitly submits an entry.
  router.post("/memory", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA memory is not connected." });
    try {
      const entry = await saveNovaMemory(pool, req.user.email, req.body || {});
      return res.status(201).json({ saved: true, entry });
    } catch (error) {
      if (error instanceof TypeError) return res.status(400).json({ error: error.message });
      if (error instanceof RangeError) return res.status(409).json({ error: error.message });
      return res.status(503).json({ error: "NOVA could not save that memory. Please try again." });
    }
  });

  router.get("/knowledge", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA knowledge storage is not connected." });
    try {
      const entries = await listNovaResearchKnowledge(pool, req.user.email, 20);
      return res.json({
        available: true,
        entries: entries.map(({ id, query, sources, createdAt }) => ({ id, query, sources, createdAt }))
      });
    } catch {
      return res.status(503).json({ available: false, error: "NOVA research knowledge is temporarily unavailable." });
    }
  });

  router.delete("/knowledge/:id", requireAuth, noGuests, limiter, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!pool) return res.status(503).json({ available: false, error: "Persistent NOVA knowledge storage is not connected." });
    try {
      const deleted = await deleteNovaResearchKnowledge(pool, req.user.email, req.params.id);
      return res.json({ deleted });
    } catch (error) {
      if (error instanceof TypeError) return res.status(400).json({ error: error.message });
      return res.status(503).json({ error: "NOVA could not delete that research entry." });
    }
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

    const researchContext = typeof req.body?.researchContext === "string"
      ? req.body.researchContext.slice(0, 20000)
      : "";
    try {
      if (typeof completeWithNovaProvider !== "function") return res.status(503).json({
        available: false,
        error: "NOVA's own model runtime is not configured or available."
      });
      let memories = [];
      let knowledgeEntries = [];
      let memoryAvailable = false;
      if (pool) {
        try {
          memories = await listNovaMemories(pool, req.user.email, 30);
          memoryAvailable = true;
        } catch {
          // Chat remains available if the optional memory database is temporarily offline.
        }
        try {
          knowledgeEntries = await listNovaResearchKnowledge(pool, req.user.email, 20);
        } catch {
          // Saved research is optional; a database issue must not block chat.
        }
      }
      const latestUserMessage = [...messages].reverse().find(message => message.role === "user")?.content || "";
      const relevantKnowledge = rankNovaResearchKnowledge(knowledgeEntries, latestUserMessage, 5);
      const savedResearchContext = relevantKnowledge.map((entry, index) =>
        "Saved research " + (index + 1) + ": " + String(entry.query || "").slice(0, 300) +
        "\\n" + String(entry.context || "").slice(0, 3500)
      ).join("\\n\\n");
      const combinedResearchContext = [researchContext, savedResearchContext].filter(Boolean).join("\\n\\n");
      const profile = createNovaProfile();
      const systemPrompt = buildNovaSystemPrompt({ profile, memories, researchContext: combinedResearchContext });
      const result = await completeWithNovaProvider({
        messages: messages.slice(-12),
        systemPrompt,
        signal: operationSignal(60000)
      });
      return res.json({
        available: true,
        name: "NOVA",
        provider: result.provider,
        model: result.model,
        memoryAvailable,
        reply: result.content
      });
    } catch (error) {
      if (killSwitch?.isStopped()) return res.status(503).json({ available: false, stopped: true, error: "NOVA was emergency-stopped." });
      const status = error?.name === "TimeoutError" ? 504 : 502;
      return res.status(status).json({
        available: false,
        error: status === 504
          ? "NOVA's reply took too long. Please try again."
          : "NOVA could not reach its model runtime. Please try again."
      });
    }
  });

  return router;
}
