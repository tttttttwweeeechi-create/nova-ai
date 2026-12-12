import test from "node:test";
import assert from "node:assert/strict";
import { fetchChatCompletion, retryDelayMs } from "./ai-provider.js";

function mockResponse(status, retryAfter = null) {
  return {
    status,
    headers: { get: name => name.toLowerCase() === "retry-after" ? retryAfter : null },
    body: { cancel: async () => {} }
  };
}

test("returns a successful primary response without retrying", async () => {
  let calls = 0;
  const result = await fetchChatCompletion({
    url: "https://example.test/chat/completions",
    body: { model: "primary", messages: [] },
    fetchImpl: async () => { calls++; return mockResponse(200); }
  });
  assert.equal(calls, 1);
  assert.equal(result.model, "primary");
  assert.equal(result.usedFallback, false);
  assert.equal(result.usedBackupProvider, false);
  assert.equal(result.response.status, 200);
});

test("retries one temporary 429 and succeeds on the primary model", async () => {
  let calls = 0;
  const result = await fetchChatCompletion({
    url: "https://example.test/chat/completions",
    body: { model: "primary", messages: [] },
    fetchImpl: async () => ++calls === 1 ? mockResponse(429, "0") : mockResponse(200)
  });
  assert.equal(calls, 2);
  assert.equal(result.response.status, 200);
  assert.equal(result.model, "primary");
});

test("uses same-provider fallback after primary remains rate limited", async () => {
  const models = [];
  const result = await fetchChatCompletion({
    url: "https://example.test/chat/completions",
    body: { model: "primary", messages: [] },
    fallbackModel: "fallback",
    fetchImpl: async (_url, options) => {
      models.push(JSON.parse(options.body).model);
      return models.length < 3 ? mockResponse(429, "0") : mockResponse(200);
    }
  });
  assert.deepEqual(models, ["primary", "primary", "fallback"]);
  assert.equal(result.model, "fallback");
  assert.equal(result.usedFallback, true);
  assert.equal(result.usedBackupProvider, false);
  assert.equal(result.response.status, 200);
});

test("uses independent provider when both primary and model fallback are quota limited", async () => {
  const calls = [];
  const result = await fetchChatCompletion({
    url: "https://groq.example/v1",
    headers: { Authorization: "Bearer primary-key" },
    body: { model: "primary", messages: [], max_completion_tokens: 1000, reasoning_effort: "high", tools: [{type:"browser_search"}], stream: false },
    fallbackModel: "fallback",
    backupProvider: { url: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "backup-key", model: "gemini-2.5-flash" },
    fetchImpl: async (url, options) => {
      const sent = JSON.parse(options.body);
      calls.push({ url, headers: options.headers, body: sent });
      return url.includes("generativelanguage.googleapis.com") ? mockResponse(200) : mockResponse(429, "30");
    }
  });
  assert.equal(calls.length, 3);
  assert.equal(result.usedBackupProvider, true);
  assert.equal(result.model, "gemini-2.5-flash");
  assert.match(calls[2].url, /generativelanguage\.googleapis\.com/);
  assert.equal(calls[2].headers.Authorization, "Bearer backup-key");
  assert.equal(calls[2].body.stream, true);
  assert.equal(calls[2].body.max_tokens, 1000);
  assert.equal("tools" in calls[2].body, false);
  assert.equal("reasoning_effort" in calls[2].body, false);
});

test("does not make another request if the caller aborts during cooldown", async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(fetchChatCompletion({
    url: "https://example.test/chat/completions",
    body: { model: "primary", messages: [] },
    signal: controller.signal,
    fetchImpl: async () => {
      calls++;
      controller.abort(new Error("cancelled"));
      return mockResponse(429, "1");
    }
  }));
  assert.equal(calls, 1);
});

test("caps provider retry-after delays", () => {
  assert.equal(retryDelayMs(mockResponse(429, "30")), null);
  assert.equal(retryDelayMs(mockResponse(429, "0")), 0);
});

test("retries a transient backup-provider 503 once", async () => {
  let backupCalls = 0;
  const result = await fetchChatCompletion({
    url: "https://groq.example/v1",
    body: { model: "primary", messages: [] },
    fallbackModel: "fallback",
    backupProvider: { url: "https://backup.example/v1", apiKey: "backup-key", model: "backup-model" },
    fetchImpl: async url => {
      if (url.includes("backup.example")) {
        backupCalls++;
        return backupCalls === 1 ? mockResponse(503) : mockResponse(200);
      }
      return mockResponse(429, "30");
    }
  });
  assert.equal(backupCalls, 2);
  assert.equal(result.response.status, 200);
  assert.equal(result.usedBackupProvider, true);
});
