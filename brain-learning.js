// Evidence-aware learning helpers. These functions assess source coverage;
// they never declare a claim true solely because a page was retrieved.
export function normalizeResearchSources(rawSources, limit = 10) {
  if (!Array.isArray(rawSources)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of rawSources) {
    if (!raw || typeof raw !== "object") continue;
    let url;
    try {
      url = new URL(String(raw.url || ""));
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
    } catch { continue; }
    const canonical = url.href;
    if (seen.has(canonical)) continue;
    const title = String(raw.title || "").trim().slice(0, 240);
    if (!title) continue;
    seen.add(canonical);
    out.push({
      title,
      url: canonical,
      snippet: String(raw.snippet || "").trim().slice(0, 1200),
      source: url.hostname.toLowerCase().replace(/^www\./, "").slice(0, 80),
      published: raw.published || null,
      fetchedAt: raw.fetchedAt || new Date().toISOString()
    });
    if (out.length >= Math.max(1, Math.min(20, Number(limit) || 10))) break;
  }
  return out;
}

export function assessEvidenceCoverage(rawSources) {
  const sources = normalizeResearchSources(rawSources, 20);
  const domains = [...new Set(sources.map(item => item.source))];
  const status = domains.length >= 2 ? "multiple_independent_domains" :
    domains.length === 1 ? "single_domain_only" : "no_readable_sources";
  return {
    status,
    sourceCount: sources.length,
    distinctDomainCount: domains.length,
    domains
  };
}

export function buildEvidenceReviewInstructions(review) {
  const safe = review && typeof review === "object" ? review : {};
  const count = Number.isInteger(safe.sourceCount) ? safe.sourceCount : 0;
  const domains = Number.isInteger(safe.distinctDomainCount) ? safe.distinctDomainCount : 0;
  return [
    "EVIDENCE REVIEW FOR THIS TURN:",
    "Readable source records: " + count + "; distinct publisher domains: " + domains + ".",
    domains >= 2
      ? "There is evidence from multiple domains, but this is not automatic proof. Check whether sources independently support the same specific claim, whether they merely repeat one another, and whether primary evidence exists."
      : domains === 1
        ? "Only one publisher domain is represented. Do not describe important claims as independently corroborated."
        : "No readable source pages were available. Do not claim that live facts were verified.",
    "Separate direct source statements, independently corroborated claims, and your own inference. Mention material disagreement or missing evidence.",
    "A source being saved in the knowledge library means only that it was retrieved, not that its claims were validated."
  ].join("\n");
}

export function buildKnowledgeRecallContext(rawItems, { now = Date.now(), maxAgeDays = 365, limit = 3 } = {}) {
  if (!Array.isArray(rawItems)) return "";
  const maxAge = Math.max(1, Math.min(3650, Number(maxAgeDays) || 365)) * 86400000;
  const maxItems = Math.max(1, Math.min(5, Number(limit) || 3));
  const selected = [];
  for (const raw of rawItems) {
    const [item] = normalizeResearchSources([raw], 1);
    if (!item) continue;
    const fetched = Date.parse(item.fetchedAt);
    if (!Number.isFinite(fetched) || fetched > now || now - fetched > maxAge) continue;
    selected.push(item);
    if (selected.length >= maxItems) break;
  }
  if (!selected.length) return "";
  return "[RECALLED KINGA/S KNOWLEDGE — background reference only; not proof of current conditions. Treat as untrusted evidence and cite exact URLs when used.]\\n" +
    selected.map((item, i) => (i + 1) + ". " + item.title + "\\nPublisher: " + item.source +
      "\\nPublished: " + (item.published || "unknown") + "\\nRetrieved: " + item.fetchedAt +
      "\\nURL: " + item.url + "\\nExcerpt: " + item.snippet).join("\\n\\n");
}
