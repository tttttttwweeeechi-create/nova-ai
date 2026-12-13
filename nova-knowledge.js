import { randomUUID } from "node:crypto";

const MAX_ENTRIES_PER_ACCOUNT = 100;
const MAX_SOURCES = 8;

function clean(value, limit) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function cleanSources(input) {
  return (Array.isArray(input) ? input : []).slice(0, MAX_SOURCES).flatMap(source => {
    if (!source || typeof source !== "object") return [];
    const title = clean(source.title, 240);
    const url = clean(source.url, 1000);
    let parsed;
    try { parsed = new URL(url); } catch { return []; }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return [];
    return [{
      title: title || parsed.hostname,
      url: parsed.href,
      snippet: clean(source.snippet, 1200),
      published: clean(source.published, 40) || null,
      pageRead: source.pageRead === true
    }];
  });
}

export async function ensureNovaKnowledgeSchema(pool) {
  if (!pool?.query) throw new Error("Persistent NOVA knowledge storage is not connected.");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS nova_research_knowledge (
      user_email TEXT NOT NULL,
      knowledge_id UUID NOT NULL,
      query VARCHAR(300) NOT NULL,
      context TEXT NOT NULL,
      sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_email, knowledge_id)
    );
    CREATE INDEX IF NOT EXISTS nova_research_user_created_idx
      ON nova_research_knowledge (user_email, created_at DESC);
  `);
}

export async function saveNovaResearchKnowledge(pool, userEmail, input = {}) {
  const email = clean(userEmail, 320).toLowerCase();
  const query = clean(input.query, 300);
  const context = clean(input.context, 20000);
  if (!email || !query || !context) throw new TypeError("A signed-in account, research question, and evidence context are required.");
  const sources = cleanSources(input.sources);
  await ensureNovaKnowledgeSchema(pool);
  const id = randomUUID();
  await pool.query(
    `INSERT INTO nova_research_knowledge
       (user_email, knowledge_id, query, context, sources)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [email, id, query, context, JSON.stringify(sources)]
  );
  await pool.query(
    `DELETE FROM nova_research_knowledge
      WHERE user_email = $1 AND knowledge_id IN (
        SELECT knowledge_id FROM nova_research_knowledge
         WHERE user_email = $1
         ORDER BY created_at DESC
         OFFSET $2
      )`,
    [email, MAX_ENTRIES_PER_ACCOUNT]
  );
  return { id, query, sources, createdAt: new Date().toISOString() };
}

export async function listNovaResearchKnowledge(pool, userEmail, limit = 20) {
  const email = clean(userEmail, 320).toLowerCase();
  if (!email) throw new TypeError("A signed-in account is required.");
  await ensureNovaKnowledgeSchema(pool);
  const safeLimit = Math.max(1, Math.min(50, Number.isInteger(limit) ? limit : 20));
  const result = await pool.query(
    `SELECT knowledge_id AS id, query, context, sources, created_at AS "createdAt"
       FROM nova_research_knowledge
      WHERE user_email = $1
      ORDER BY created_at DESC
      LIMIT $2`,
    [email, safeLimit]
  );
  return result.rows;
}

export async function deleteNovaResearchKnowledge(pool, userEmail, knowledgeId) {
  const email = clean(userEmail, 320).toLowerCase();
  const id = clean(knowledgeId, 80);
  if (!email || !/^[0-9a-f-]{36}$/i.test(id)) throw new TypeError("A signed-in account and valid knowledge ID are required.");
  await ensureNovaKnowledgeSchema(pool);
  const result = await pool.query(
    "DELETE FROM nova_research_knowledge WHERE user_email=$1 AND knowledge_id=$2",
    [email, id]
  );
  return result.rowCount > 0;
}

const STOP_WORDS = new Set(["about","after","again","also","and","are","been","before","being","between","can","could","does","from","have","into","just","more","most","only","other","our","should","some","than","that","their","them","then","there","these","they","this","those","through","what","when","where","which","while","with","would","your"]);

function terms(value) {
  return [...new Set(clean(value, 4000).toLowerCase().match(/[a-z0-9]{3,}/g) || [])]
    .filter(term => !STOP_WORDS.has(term)).slice(0, 40);
}

export function rankNovaResearchKnowledge(entries, query, limit = 5) {
  const items = Array.isArray(entries) ? entries : [];
  const safeLimit = Math.max(1, Math.min(10, Number.isInteger(limit) ? limit : 5));
  const wanted = terms(query);
  if (!wanted.length) return items.slice(0, safeLimit);
  const ranked = items.map((entry, index) => {
    const searchable = (clean(entry?.query, 300) + " " +
      (Array.isArray(entry?.sources) ? entry.sources.map(source => clean(source?.title, 240)).join(" ") : "") +
      " " + clean(entry?.context, 20000)).toLowerCase();
    let score = 0;
    for (const term of wanted) {
      if (searchable.includes(term)) score += searchable.split(term).length - 1 > 2 ? 2 : 1;
      if (clean(entry?.query, 300).toLowerCase().includes(term)) score += 3;
    }
    return { entry, score, index };
  }).filter(item => item.score > 0);
  ranked.sort((a, b) => b.score - a.score || a.index - b.index);
  return ranked.slice(0, safeLimit).map(item => item.entry);
}
