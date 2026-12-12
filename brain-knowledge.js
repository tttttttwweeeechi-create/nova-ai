// Persistent public-source knowledge helpers for the KingA/S brain.
// This module is deterministic and does not access the network or database.
export function cleanKnowledgeItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const title = String(raw.title || "").trim().slice(0, 240);
  const urlValue = String(raw.url || "").trim();
  const snippet = String(raw.snippet || "").trim().slice(0, 1200);
  const source = String(raw.source || "Unknown source").trim().slice(0, 80);
  if (!title || !urlValue) return null;
  let url;
  try {
    url = new URL(urlValue);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
  } catch { return null; }
  const publishedDate = Date.parse(raw.published || "");
  const fetchedDate = Date.parse(raw.fetchedAt || "");
  return {
    title,
    url: url.href,
    snippet,
    source,
    published: Number.isFinite(publishedDate) ? new Date(publishedDate).toISOString() : null,
    fetchedAt: Number.isFinite(fetchedDate) ? new Date(fetchedDate).toISOString() : new Date().toISOString()
  };
}

function queryTokens(value) {
  const stop = new Set("the and for with about this that what whats how why can could you your please help tell give show explain are was were does did from into onto have has had who when where which".split(" "));
  return [...new Set(String(value || "").toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .split(/[^a-z0-9]+/)
    .filter(word => word.length > 2 && !stop.has(word)))];
}

export function mergeKnowledgeItems(existing, incoming, limit = 500) {
  const merged = new Map();
  for (const raw of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    const item = cleanKnowledgeItem(raw);
    if (!item) continue;
    const prior = merged.get(item.url);
    if (!prior || Date.parse(item.fetchedAt) >= Date.parse(prior.fetchedAt)) merged.set(item.url, item);
  }
  return [...merged.values()]
    .sort((a, b) => Date.parse(b.published || b.fetchedAt) - Date.parse(a.published || a.fetchedAt))
    .slice(0, Math.max(0, Math.min(1000, Number(limit) || 500)));
}

export function rankKnowledgeItems(query, items, limit = 8) {
  const terms = queryTokens(query);
  if (!terms.length || !Array.isArray(items)) return [];
  return items.map(item => {
    const title = String(item.title || "").toLowerCase();
    const rest = (String(item.snippet || "") + " " + String(item.source || "")).toLowerCase();
    let score = 0;
    let matched = 0;
    for (const term of terms) {
      if (title.includes(term)) { score += 4; matched++; }
      else if (rest.includes(term)) { score += 1; matched++; }
    }
    const published = Date.parse(item.published || "");
    const fetched = Date.parse(item.fetchedAt || "");
    const date = Number.isFinite(published) ? published : fetched;
    const ageDays = Number.isFinite(date) ? Math.max(0, (Date.now() - date) / 86400000) : 365;
    score += Math.max(0, 1 - ageDays / 365);
    return { ...item, score, matched };
  }).filter(item => item.matched >= Math.min(2, terms.length))
    .sort((a, b) => b.score - a.score || Date.parse(b.published || b.fetchedAt) - Date.parse(a.published || a.fetchedAt))
    .slice(0, Math.max(0, Math.min(20, Number(limit) || 8)));
}
