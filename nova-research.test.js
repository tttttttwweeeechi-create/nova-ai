import test from "node:test";
import assert from "node:assert/strict";
import { researchForMessage } from "./research.js";

test("NOVA free research mode never calls paid search API providers", async () => {
  const saved = {
    tavily: process.env.TAVILY_API_KEY,
    brave: process.env.BRAVE_API_KEY,
    serper: process.env.SERPER_API_KEY,
    fetch: globalThis.fetch
  };
  process.env.TAVILY_API_KEY = "test-tavily-key";
  process.env.BRAVE_API_KEY = "test-brave-key";
  process.env.SERPER_API_KEY = "test-serper-key";
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    return { ok: true, text: async () => "<rss><channel></channel></rss>" };
  };
  try {
    const result = await researchForMessage(
      [{ role: "user", content: "Search the web for a harmless test topic" }],
      AbortSignal.timeout(2000),
      { disableApiProviders: true }
    );
    assert.equal(result.attempted, true);
    assert.equal(calls.some(url => /api\.tavily\.com|api\.search\.brave\.com|google\.serper\.dev/.test(url)), false);
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.tavily === undefined) delete process.env.TAVILY_API_KEY; else process.env.TAVILY_API_KEY = saved.tavily;
    if (saved.brave === undefined) delete process.env.BRAVE_API_KEY; else process.env.BRAVE_API_KEY = saved.brave;
    if (saved.serper === undefined) delete process.env.SERPER_API_KEY; else process.env.SERPER_API_KEY = saved.serper;
  }
});
