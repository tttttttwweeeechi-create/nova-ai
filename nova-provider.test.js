import test from "node:test";
import assert from "node:assert/strict";
import { getNovaProviderConfig, requestNovaCompletion } from "./nova-provider.js";

const config = {
  apiKey: "test-secret",
  model: "nova-test-model",
  endpoint: "https://provider.example/v1/chat/completions"
};

test("self-hosted provider can be configured without an external API key", () => {
  assert.equal(getNovaProviderConfig({}), null);
  const local = getNovaProviderConfig({
    NOVA_AI_PROVIDER: "self-hosted",
    NOVA_AI_MODEL: "qwen3:4b",
    NOVA_AI_BASE_URL: "http://ollama.internal:11434/v1",
    NOVA_AI_ALLOW_PRIVATE_HTTP: "true"
  });
  assert.equal(local.provider, "self-hosted");
  assert.equal(local.apiKey, "");
  assert.equal(local.endpoint, "http://ollama.internal:11434/v1/chat/completions");
});

test("provider config accepts HTTPS and rejects unsafe or unapproved HTTP URLs", () => {
  const valid = getNovaProviderConfig({
    NOVA_AI_PROVIDER: "openai-compatible",
    NOVA_AI_API_KEY: "key",
    NOVA_AI_MODEL: "model",
    NOVA_AI_BASE_URL: "https://provider.example/v1/"
  });
  assert.equal(valid.endpoint, "https://provider.example/v1/chat/completions");
  assert.equal(getNovaProviderConfig({
    NOVA_AI_PROVIDER: "openai-compatible", NOVA_AI_API_KEY: "key",
    NOVA_AI_MODEL: "model", NOVA_AI_BASE_URL: "http://provider.example/v1"
  }), null);
  assert.equal(getNovaProviderConfig({
    NOVA_AI_API_KEY: "key", NOVA_AI_MODEL: "model",
    NOVA_AI_BASE_URL: "https://user:pass@provider.example/v1"
  }), null);
  assert.equal(getNovaProviderConfig({
    NOVA_AI_MODEL: "model", NOVA_AI_BASE_URL: "http://provider.example/v1",
    NOVA_AI_ALLOW_PRIVATE_HTTP: "true"
  }), null);
  assert.equal(getNovaProviderConfig({
    NOVA_AI_MODEL: "model", NOVA_AI_BASE_URL: "http://10.0.0.8:11434/v1",
    NOVA_AI_ALLOW_PRIVATE_HTTP: "true"
  }).endpoint, "http://10.0.0.8:11434/v1/chat/completions");
  assert.equal(getNovaProviderConfig({
    NOVA_AI_MODEL: "model", NOVA_AI_BASE_URL: "http://localhost:11434/v1"
  }), null);
});

test("sends NOVA identity and messages to its independent provider", async () => {
  let request;
  const result = await requestNovaCompletion({
    config,
    systemPrompt: "You are NOVA.",
    messages: [{ role: "user", content: "Investigate this issue." }],
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: "I will investigate independently." } }],
          usage: { total_tokens: 18 }
        })
      };
    }
  });
  assert.equal(request.url, config.endpoint);
  assert.equal(request.options.headers.Authorization, "Bearer test-secret");
  assert.equal(request.body.model, config.model);
  assert.equal(request.body.messages[0].content, "You are NOVA.");
  assert.equal(result.content, "I will investigate independently.");
  assert.equal(result.usage.total_tokens, 18);
  assert.equal(JSON.stringify(result).includes("test-secret"), false);
});

test("does not send an Authorization header to a private self-hosted runtime by default", async () => {
  const local = getNovaProviderConfig({
    NOVA_AI_MODEL: "qwen3:4b",
    NOVA_AI_BASE_URL: "http://ollama.internal:11434/v1",
    NOVA_AI_ALLOW_PRIVATE_HTTP: "true"
  });
  let headers;
  await requestNovaCompletion({
    config: local,
    messages: [{ role: "user", content: "Hello NOVA" }],
    fetchImpl: async (_url, options) => {
      headers = options.headers;
      return { ok: true, json: async () => ({ choices: [{ message: { content: "Ready." } }] }) };
    }
  });
  assert.equal(Object.hasOwn(headers, "Authorization"), false);
});

test("returns a safe unavailable result when no provider is configured", async () => {
  const result = await requestNovaCompletion({ config: null, messages: [] });
  assert.equal(result.available, false);
});

test("rejects malformed messages before making a network request", async () => {
  let called = false;
  await assert.rejects(requestNovaCompletion({
    config,
    messages: [{ role: "system", content: "not allowed as a chat turn" }],
    fetchImpl: async () => { called = true; }
  }), /invalid conversation message/);
  assert.equal(called, false);
});

test("does not expose provider response bodies on errors", async () => {
  await assert.rejects(requestNovaCompletion({
    config,
    messages: [{ role: "user", content: "hello" }],
    fetchImpl: async () => ({ ok: false, status: 401, text: async () => "secret diagnostic" })
  }), error => {
    assert.match(error.message, /HTTP 401/);
    assert.equal(error.message.includes("secret diagnostic"), false);
    return true;
  });
});
