import test from "node:test";
import assert from "node:assert/strict";
import { createNovaResearchScheduler } from "./nova-research-scheduler.js";

function killSwitch(stopped = false) {
  return {
    isStopped: () => stopped,
    getSignal: () => new AbortController().signal,
    stop: () => { stopped = true; }
  };
}

test("background research remains disabled unless both explicit switches and a database exist", () => {
  const disabled = createNovaResearchScheduler({
    pool: {},
    env: { NOVA_BACKGROUND_RESEARCH_ENABLED: "true", NOVA_CONTAINMENT_ENABLED: "false" },
    autoStart: false
  });
  assert.equal(disabled.enabled, false);
  const noDatabase = createNovaResearchScheduler({
    pool: null,
    env: { NOVA_BACKGROUND_RESEARCH_ENABLED: "true", NOVA_CONTAINMENT_ENABLED: "true" },
    autoStart: false
  });
  assert.equal(noDatabase.enabled, false);
});

test("scheduler saves bounded research only for an owner-created due watch", async () => {
  let researchCalls = 0;
  let saveCalls = 0;
  const scheduler = createNovaResearchScheduler({
    pool: {},
    killSwitch: killSwitch(),
    env: { NOVA_BACKGROUND_RESEARCH_ENABLED: "true", NOVA_CONTAINMENT_ENABLED: "true" },
    autoStart: false,
    claimDue: async () => ({ id: "watch-1", userEmail: "owner@example.com", query: "AI model releases" }),
    research: async (messages, _signal, options) => {
      researchCalls += 1;
      assert.match(messages[0].content, /AI model releases/);
      assert.equal(options.disableApiProviders, true);
      return { context: "Untrusted source evidence.", sources: [{ title: "Source", url: "https://example.com/article" }] };
    },
    saveKnowledge: async (_pool, email, input) => {
      saveCalls += 1;
      assert.equal(email, "owner@example.com");
      assert.equal(input.query, "AI model releases");
    }
  });
  const result = await scheduler.tick();
  assert.deepEqual(result, { ran: true, saved: true, watchId: "watch-1" });
  assert.equal(researchCalls, 1);
  assert.equal(saveCalls, 1);
  scheduler.stop();
});

test("scheduler does not start work after the emergency stop", async () => {
  let called = false;
  const scheduler = createNovaResearchScheduler({
    pool: {},
    killSwitch: killSwitch(true),
    env: { NOVA_BACKGROUND_RESEARCH_ENABLED: "true", NOVA_CONTAINMENT_ENABLED: "true" },
    autoStart: false,
    claimDue: async () => { called = true; return null; }
  });
  const result = await scheduler.tick();
  assert.equal(result.reason, "disabled_or_stopped");
  assert.equal(called, false);
  scheduler.stop();
});
