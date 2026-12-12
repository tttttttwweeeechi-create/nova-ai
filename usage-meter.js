const finiteNonNegative = value => value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

export function estimateTokenCount(text) {
  const value = String(text || "");
  return value ? Math.ceil(value.length / 4) : 0;
}

export function normalizeProviderUsage(raw) {
  if (!raw || typeof raw !== "object") return null;
  const input = Number(raw.prompt_tokens ?? raw.input_tokens ?? raw.inputTokenCount);
  const output = Number(raw.completion_tokens ?? raw.output_tokens ?? raw.outputTokenCount);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) return null;
  return {
    inputTokens: Math.floor(input),
    outputTokens: Math.floor(output),
    source: "provider"
  };
}

export function calculateEstimatedCostUsd({ inputTokens, outputTokens, inputRatePerMillion, outputRatePerMillion }) {
  if (!finiteNonNegative(inputRatePerMillion) || !finiteNonNegative(outputRatePerMillion)) return null;
  if (!finiteNonNegative(inputTokens) || !finiteNonNegative(outputTokens)) return null;
  return Number(((Number(inputTokens) * Number(inputRatePerMillion) +
    Number(outputTokens) * Number(outputRatePerMillion)) / 1_000_000).toFixed(8));
}

export function buildUsageRecord({
  accountEmail, feature, provider, model, inputTokens, outputTokens,
  usageSource = "estimated", inputRatePerMillion, outputRatePerMillion, status = "success"
}) {
  const email = String(accountEmail || "").trim().toLowerCase();
  if (!email || email.length > 254) throw new Error("A valid account email is required.");
  const safeText = (value, max) => String(value || "unknown").trim().slice(0, max) || "unknown";
  const input = Math.max(0, Math.floor(Number(inputTokens) || 0));
  const output = Math.max(0, Math.floor(Number(outputTokens) || 0));
  return {
    accountEmail: email,
    feature: safeText(feature, 32),
    provider: safeText(provider, 48),
    model: safeText(model, 120),
    inputTokens: input,
    outputTokens: output,
    usageSource: usageSource === "provider" ? "provider" : "estimated",
    estimatedCostUsd: calculateEstimatedCostUsd({
      inputTokens: input, outputTokens: output, inputRatePerMillion, outputRatePerMillion
    }),
    status: status === "success" ? "success" : "failed"
  };
}
