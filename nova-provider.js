// NOVA's model connection. Self-hosted Ollama/vLLM/llama.cpp endpoints can use
// the OpenAI-compatible /v1/chat/completions interface. Secrets stay server-side.
export function getNovaProviderConfig(env = process.env) {
  const provider = String(env.NOVA_AI_PROVIDER || "self-hosted").trim().toLowerCase();
  const apiKey = String(env.NOVA_AI_API_KEY || "").trim();
  const model = String(env.NOVA_AI_MODEL || "").trim();
  const rawBaseUrl = String(env.NOVA_AI_BASE_URL || "").trim();
  if (!["self-hosted", "ollama", "openai-compatible"].includes(provider)) return null;
  if (!model || !rawBaseUrl) return null;
  if (provider === "openai-compatible" && !apiKey) return null;

  let parsed;
  try { parsed = new URL(rawBaseUrl); } catch { return null; }
  const allowPrivateHttp = String(env.NOVA_AI_ALLOW_PRIVATE_HTTP || "").toLowerCase() === "true";
  if ((parsed.protocol !== "https:" && !(parsed.protocol === "http:" && allowPrivateHttp)) ||
      parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (!parsed.hostname) return null;

  return Object.freeze({
    provider: provider === "ollama" ? "self-hosted" : provider,
    apiKey,
    model,
    endpoint: parsed.origin + parsed.pathname.replace(/\\/+$/, "") + "/chat/completions"
  });
}

export async function requestNovaCompletion({
  messages,
  systemPrompt,
  config = getNovaProviderConfig(),
  fetchImpl = fetch,
  signal
} = {}) {
  if (!config) {
    return { available: false, reason: "NOVA's model provider is not configured." };
  }
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 40) {
    throw new TypeError("NOVA requires between 1 and 40 conversation messages.");
  }

  const safeMessages = messages.map(message => {
    const role = ["user", "assistant"].includes(message?.role) ? message.role : null;
    if (!role || typeof message.content !== "string") {
      throw new TypeError("NOVA received an invalid conversation message.");
    }
    return { role, content: message.content.slice(0, 12000) };
  });

  const headers = { "Content-Type": "application/json" };
  if (config.apiKey) headers.Authorization = "Bearer " + config.apiKey;
  const response = await fetchImpl(config.endpoint, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: config.model,
      messages: [
        ...(systemPrompt ? [{ role: "system", content: String(systemPrompt).slice(0, 16000) }] : []),
        ...safeMessages
      ],
      stream: false
    })
  });

  if (!response.ok) {
    throw new Error("NOVA's model provider returned HTTP " + response.status + ".");
  }

  let data;
  try { data = await response.json(); }
  catch { throw new Error("NOVA's model provider returned an unreadable response."); }

  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("NOVA's model provider returned no assistant message.");
  }

  return {
    available: true,
    provider: config.provider || "openai-compatible",
    model: config.model,
    content: content.trim(),
    usage: data.usage && typeof data.usage === "object" ? data.usage : null
  };
}
