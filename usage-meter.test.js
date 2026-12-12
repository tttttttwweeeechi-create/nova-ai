import test from "node:test";
import assert from "node:assert/strict";
import { estimateTokenCount, normalizeProviderUsage, calculateEstimatedCostUsd, buildUsageRecord } from "./usage-meter.js";

test("estimates a bounded token count from text length", () => {
  assert.equal(estimateTokenCount("12345678"), 2);
  assert.equal(estimateTokenCount(""), 0);
});

test("normalizes provider usage formats", () => {
  assert.deepEqual(normalizeProviderUsage({ prompt_tokens: 12, completion_tokens: 8 }), {
    inputTokens: 12, outputTokens: 8, source: "provider"
  });
  assert.deepEqual(normalizeProviderUsage({ input_tokens: 7, output_tokens: 4 }), {
    inputTokens: 7, outputTokens: 4, source: "provider"
  });
  assert.equal(normalizeProviderUsage({ prompt_tokens: "bad", completion_tokens: 2 }), null);
});

test("calculates cost only when explicit rates are configured", () => {
  assert.equal(calculateEstimatedCostUsd({ inputTokens: 1000000, outputTokens: 500000, inputRatePerMillion: 0.2, outputRatePerMillion: 0.8 }), 0.6);
  assert.equal(calculateEstimatedCostUsd({ inputTokens: 10, outputTokens: 2 }), null);\n  assert.equal(calculateEstimatedCostUsd({ inputTokens: 10, outputTokens: 2, inputRatePerMillion: null, outputRatePerMillion: null }), null);
});

test("builds privacy-minimal usage records and labels estimates", () => {
  const record = buildUsageRecord({
    accountEmail: " OWNER@example.com ", feature: "chat", provider: "groq", model: "test-model",
    inputTokens: 10, outputTokens: 5, inputRatePerMillion: 1, outputRatePerMillion: 2
  });
  assert.equal(record.accountEmail, "owner@example.com");
  assert.equal(record.usageSource, "estimated");
  assert.equal(record.estimatedCostUsd, 0.00002);
  assert.equal(record.status, "success");
  assert.equal("apiKey" in record, false);
});
