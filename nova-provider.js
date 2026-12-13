// NOVA's independent OpenAI-compatible model connection.
// Credentials are supplied by the hosting environment and never returned to callers.
export function getNovaProviderConfig(env = process.env) {
  const apiKey = String(env.NOVA_AI_API_KEY || "").trim();
  const model = String(env.NOVA_AI_MODEL || "").trim();
  const rawBaseUrl = String(env.NOVA_AI_BASE_URL || "").trim();
  if (!apiKey || !model || !rawBaseUrl) return null;

  let parsed;
  try { parsed = new URL(rawBaseUrl); } catch { return null; }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
      parsed.search || parsed.hash) return null;

  return Object.freeze({
    apiKey,
    model,
    endpoint: parsed.origin + parsed.pathname.replace(/\/+$/, "") + "/chat/completions"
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

  const response = await fetchImpl(config.endpoint, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + config.apiKey,
      "Content-Type": "application/json"
    },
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
    // Do not expose provider response bodies: they may contain sensitive diagnostics.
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
    model: config.model,
    content: content.trim(),
    usage: data.usage && typeof data.usage === "object" ? data.usage : null
  };
}
