// Resilient OpenAI-compatible chat completion request helper.
// Retries a short, explicitly temporary 429 once, then optionally tries a configured fallback model.
export function retryDelayMs(response) {
  const raw = response?.headers?.get?.("retry-after");
  if (!raw) return 500;
  const seconds = Number(raw);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
  return Number.isFinite(ms) && ms >= 0 ? (ms <= 2000 ? ms : null) : 500;
}

function wait(ms, signal) {
  if (!ms) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error("Request aborted"));
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(signal.reason || new Error("Request aborted"));
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export async function fetchChatCompletion({
  url, headers, body, signal, fallbackModel = "", fetchImpl = fetch
}) {
  const originalBody = typeof body === "string" ? JSON.parse(body) : { ...body };
  const primaryModel = originalBody.model;
  let response = await fetchImpl(url, {
    method: "POST", headers, signal, body: JSON.stringify(originalBody)
  });

  if (response.status !== 429) {
    return { response, model: primaryModel, usedFallback: false };
  }
  await response.body?.cancel?.().catch?.(() => {});

  // A short retry helps with transient per-minute limits without holding a
  // web request open for long provider cooldown windows.
  const retryDelay = retryDelayMs(response);
  if (retryDelay !== null) {
    await wait(retryDelay, signal);
    response = await fetchImpl(url, {
      method: "POST", headers, signal, body: JSON.stringify(originalBody)
    });
  }
  if (response.status !== 429 || !fallbackModel || fallbackModel === primaryModel) {
    return { response, model: primaryModel, usedFallback: false };
  }
  await response.body?.cancel?.().catch?.(() => {});

  const fallbackBody = { ...originalBody, model: fallbackModel };
  delete fallbackBody.reasoning_effort;
  response = await fetchImpl(url, {
    method: "POST", headers, signal, body: JSON.stringify(fallbackBody)
  });
  return { response, model: fallbackModel, usedFallback: true };
}
