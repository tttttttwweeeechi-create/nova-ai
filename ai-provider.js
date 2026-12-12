// Resilient OpenAI-compatible chat completion helper.
// Tries a short primary retry, a same-provider model fallback, then an optional
// independent provider. Long quota cooldowns are not retried inside a web request.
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

async function send(url, headers, body, signal, fetchImpl) {
  return fetchImpl(url, { method: "POST", headers, signal, body: JSON.stringify(body) });
}

function backupRequestBody(originalBody, model) {
  const body = { ...originalBody, model, stream: true };
  delete body.reasoning_effort;
  delete body.tools;
  delete body.tool_choice;
  delete body.citation_options;
  // Gemini's OpenAI-compatible endpoint uses max_tokens.
  if (body.max_completion_tokens !== undefined) {
    body.max_tokens = body.max_completion_tokens;
    delete body.max_completion_tokens;
  }
  return body;
}

export async function fetchChatCompletion({
  url, headers, body, signal, fallbackModel = "", backupProvider = null, fetchImpl = fetch
}) {
  const originalBody = typeof body === "string" ? JSON.parse(body) : { ...body };
  const primaryModel = originalBody.model;
  let response = await send(url, headers, originalBody, signal, fetchImpl);

  if (response.status !== 429) {
    return { response, model: primaryModel, usedFallback: false, usedBackupProvider: false };
  }
  await response.body?.cancel?.().catch?.(() => {});

  const retryDelay = retryDelayMs(response);
  if (retryDelay !== null) {
    await wait(retryDelay, signal);
    response = await send(url, headers, originalBody, signal, fetchImpl);
  }
  if (response.status !== 429) {
    return { response, model: primaryModel, usedFallback: false, usedBackupProvider: false };
  }
  await response.body?.cancel?.().catch?.(() => {});

  if (fallbackModel && fallbackModel !== primaryModel) {
    const fallbackBody = { ...originalBody, model: fallbackModel };
    delete fallbackBody.reasoning_effort;
    response = await send(url, headers, fallbackBody, signal, fetchImpl);
    if (response.status !== 429) {
      return { response, model: fallbackModel, usedFallback: true, usedBackupProvider: false };
    }
    await response.body?.cancel?.().catch?.(() => {});
  }

  const backupUrlRaw = String(backupProvider?.url || "").trim();
  const backupUrl = backupUrlRaw.endsWith("/") ? backupUrlRaw.slice(0, -1) : backupUrlRaw;
  const backupKey = String(backupProvider?.apiKey || "").trim();
  const backupModel = String(backupProvider?.model || "").trim();
  if (backupUrl && backupKey && backupModel) {
    const backupHeaders = {
      "Authorization": "Bearer " + backupKey,
      "Content-Type": "application/json"
    };
    const backupBody = backupRequestBody(originalBody, backupModel);
    let backupResponse = await send(backupUrl + "/chat/completions", backupHeaders, backupBody, signal, fetchImpl);
    // A single short retry helps with transient independent-provider 5xx outages.
    if ([502, 503, 504].includes(backupResponse.status)) {
      await backupResponse.body?.cancel?.().catch?.(() => {});
      await wait(350, signal);
      backupResponse = await send(backupUrl + "/chat/completions", backupHeaders, backupBody, signal, fetchImpl);
    }
    return {
      response: backupResponse,
      model: backupModel,
      usedFallback: Boolean(fallbackModel && fallbackModel !== primaryModel),
      usedBackupProvider: true
    };
  }
  return {
    response,
    model: fallbackModel && fallbackModel !== primaryModel ? fallbackModel : primaryModel,
    usedFallback: Boolean(fallbackModel && fallbackModel !== primaryModel),
    usedBackupProvider: false
  };
}
