// Extract only explicit URL citation annotations supplied by the provider.
// Plain-text citation markers are intentionally ignored because they do not
// identify a durable source URL.
export function extractGroqCitationSources(message) {
  if (!message || typeof message !== "object") return [];
  const annotations = [
    ...(Array.isArray(message.annotations) ? message.annotations : []),
    ...(Array.isArray(message.content)
      ? message.content.flatMap(part => Array.isArray(part?.annotations) ? part.annotations : [])
      : [])
  ];
  const out = [];
  const seen = new Set();
  for (const annotation of annotations) {
    const citation = annotation?.url_citation || annotation;
    if (annotation?.type && annotation.type !== "url_citation") continue;
    const url = String(citation?.url || "").trim();
    let parsed;
    try {
      parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) continue;
    } catch { continue; }
    if (seen.has(parsed.href)) continue;
    seen.add(parsed.href);
    out.push({
      title: String(citation.title || parsed.hostname).trim().slice(0, 240),
      url: parsed.href,
      snippet: "",
      source: parsed.hostname,
      published: null,
      fetchedAt: new Date().toISOString()
    });
    if (out.length >= 10) break;
  }
  return out;
}
