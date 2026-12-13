import { researchForMessage } from "./research.js";
import { evaluateNovaAction } from "./nova-containment.js";
import { claimDueNovaResearchWatch } from "./nova-watches.js";
import { saveNovaResearchKnowledge } from "./nova-knowledge.js";

export function createNovaResearchScheduler({
  pool = null,
  killSwitch = null,
  env = process.env,
  intervalMs = 60_000,
  research = researchForMessage,
  claimDue = claimDueNovaResearchWatch,
  saveKnowledge = saveNovaResearchKnowledge,
  autoStart = true
} = {}) {
  const enabled = Boolean(pool) &&
    env.NOVA_BACKGROUND_RESEARCH_ENABLED === "true" &&
    env.NOVA_CONTAINMENT_ENABLED === "true";
  let running = false;
  let windowStartedAt = Date.now();
  let tasksThisHour = 0;
  let timer = null;

  async function tick() {
    if (!enabled || killSwitch?.isStopped?.()) return { ran: false, reason: "disabled_or_stopped" };
    if (Date.now() - windowStartedAt >= 60 * 60 * 1000) {
      windowStartedAt = Date.now();
      tasksThisHour = 0;
    }
    if (running || tasksThisHour >= 5) return { ran: false, reason: "limit_reached" };
    const decision = evaluateNovaAction("web_research", {
      containmentEnabled: env.NOVA_CONTAINMENT_ENABLED === "true",
      killSwitch: killSwitch?.isStopped?.() === true
    });
    if (!decision.allowed) return { ran: false, reason: decision.reason };

    running = true;
    try {
      const watch = await claimDue(pool);
      if (!watch) return { ran: false, reason: "nothing_due" };
      tasksThisHour += 1;
      const signal = killSwitch?.getSignal?.()
        ? AbortSignal.any([killSwitch.getSignal(), AbortSignal.timeout(30_000)])
        : AbortSignal.timeout(30_000);
      const result = await research(
        [{ role: "user", content: "Search the web for " + String(watch.query || "").slice(0, 1200) }],
        signal,
        { disableApiProviders: true, maxPages: 8, maxPageBytes: 375000, maxSearchBytes: 1000000 }
      );
      let saved = false;
      if (result?.context && result?.sources?.length && !killSwitch?.isStopped?.()) {
        try {
          await saveKnowledge(pool, watch.userEmail, {
            query: watch.query,
            context: result.context,
            sources: result.sources
          });
          saved = true;
        } catch {
          // Keep the scheduler alive if optional knowledge persistence fails.
        }
      }
      return { ran: true, saved, watchId: watch.id };
    } catch {
      return { ran: false, reason: killSwitch?.isStopped?.() ? "stopped" : "research_failed" };
    } finally {
      running = false;
    }
  }

  if (enabled && autoStart) {
    timer = setInterval(() => { void tick(); }, Math.max(15_000, intervalMs));
    timer.unref?.();
    void tick();
  }

  return Object.freeze({
    enabled,
    tick,
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    }
  });
}
