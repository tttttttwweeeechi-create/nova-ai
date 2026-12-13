import net from "node:net";

// NOVA's model connection. The endpoint is operator-configured; redirects are
// disabled so bearer credentials cannot be forwarded to another destination.
function isPrivateIPv4(host) {
  if (net.isIP(host) !== 4) return false;
  const [a,b] = host.split(".").map(Number);
  return a === 10 || a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168);
}
function isPrivateIPv6(host) {
  const value = host.toLowerCase();
  return net.isIP(value) === 6 &&
    (value === "::1" || /^f[cd][0-9a-f]{2}:/i.test(value));
}
function isLocalName(host) {
  const value = host.toLowerCase();
  return value === "localhost" || value.endsWith(".localhost") ||
    value.endsWith(".local") || value.endsWith(".internal") || !value.includes(".");
}
function boundedPrivateHostAllowed(host, env) {
  const allowed = String(env.NOVA_AI_PRIVATE_HOST_ALLOWLIST || "")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(host.toLowerCase());
}

export function getNovaProviderConfig(env = process.env) {
  const provider = String(env.NOVA_AI_PROVIDER || "self-hosted").trim().toLowerCase();
  const apiKey = String(env.NOVA_AI_API_KEY || "").trim();
  const model = String(env.NOVA_AI_MODEL || "").trim();
  const rawBaseUrl = String(env.NOVA_AI_BASE_URL || "").trim();
  if (!["self-hosted", "ollama", "openai-compatible"].includes(provider)) return null;
  if (!model || !rawBaseUrl) return null;
  if (provider === "openai-compatible" && !apiKey) return null;
  if (provider === "openai-compatible" && env.NOVA_AI_EXTERNAL_DATA_APPROVED !== "true") return null;

  let parsed;
  try { parsed = new URL(rawBaseUrl); } catch { return null; }
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const allowPrivateHttp = String(env.NOVA_AI_ALLOW_PRIVATE_HTTP || "").toLowerCase() === "true";
  if (parsed.username || parsed.password || parsed.search || parsed.hash || !host) return null;

  if (parsed.protocol === "https:") {
    // Public hosted inference receives NOVA prompts and attached memory. Require
    // explicit review of that provider's data handling before sending anything.
    if (env.NOVA_AI_EXTERNAL_DATA_APPROVED !== "true") return null;
    // HTTPS model providers must use a public hostname, not a cloud metadata,
    // loopback, or private service address.
    if (net.isIP(host) || isLocalName(host)) return null;
  } else if (parsed.protocol === "http:" && allowPrivateHttp) {
    const privateIp = isPrivateIPv4(host) || isPrivateIPv6(host);
    const approvedPrivateName = isLocalName(host) && boundedPrivateHostAllowed(host, env);
    if (!privateIp && !approvedPrivateName) return null;
  } else {
    return null;
  }

  return Object.freeze({
    provider: provider === "ollama" ? "self-hosted" : provider,
    apiKey,
    model,
    endpoint: parsed.origin + parsed.pathname.replace(/\/+$/, "") + "/chat/completions"
  });
}

async function readJsonBounded(response, maxBytes = 2_000_000) {
  const declared = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error("NOVA model response exceeded the configured size limit.");
  }
  let text;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    text = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel("Model response byte limit exceeded.");
          throw new Error("NOVA model response exceeded the configured size limit.");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock?.();
    }
  } else {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new Error("NOVA model response exceeded the configured size limit.");
    }
    text = new TextDecoder().decode(buffer);
  }
  try { return JSON.parse(text); }
  catch { throw new Error("NOVA's model provider returned an unreadable response."); }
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
    redirect: "error",
    body: JSON.stringify({
      model: config.model,
      messages: [
        ...(systemPrompt ? [{ role: "system", content: String(systemPrompt).slice(0, 40000) }] : []),
        ...safeMessages
      ],
      stream: false
    })
  });

  if (!response.ok) {
    throw new Error("NOVA's model provider returned HTTP " + response.status + ".");
  }

  const data = await readJsonBounded(response);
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
