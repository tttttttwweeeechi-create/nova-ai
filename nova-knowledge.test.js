import test from "node:test";
import assert from "node:assert/strict";
import {
  saveNovaResearchKnowledge,
  listNovaResearchKnowledge,
  deleteNovaResearchKnowledge,
  rankNovaResearchKnowledge
} from "./nova-knowledge.js";

function createPool() {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT knowledge_id AS id")) {
        return { rows: [{ id: "00000000-0000-4000-8000-000000000001", query: "test", context: "evidence", sources: [], createdAt: new Date().toISOString() }] };
      }
      if (sql.startsWith("DELETE FROM nova_research_knowledge")) return { rowCount: 1, rows: [] };
      return { rowCount: 1, rows: [] };
    }
  };
}

test("research knowledge is saved with account scope and sanitized source references", async () => {
  const pool = createPool();
  const saved = await saveNovaResearchKnowledge(pool, "Owner@Example.com", {
    query: "  verify this topic  ",
    context: "  Untrusted source evidence.  ",
    sources: [
      { title: "Publisher", url: "https://example.com/article", snippet: "Useful excerpt", published: "2026-12-01", pageRead: true },
      { title: "Bad URL", url: "javascript:alert(1)" },
      { title: "Credential URL", url: "https://user:pass@example.com/" }
    ]
  });
  assert.match(saved.id, /^[0-9a-f-]{36}$/i);
  const insert = pool.calls.find(call => call.sql.includes("INSERT INTO nova_research_knowledge"));
  assert.equal(insert.params[0], "owner@example.com");
  assert.equal(insert.params[2], "verify this topic");
  assert.equal(insert.params[3], "Untrusted source evidence.");
  const sources = JSON.parse(insert.params[4]);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].url, "https://example.com/article");
  assert.equal(sources[0].pageRead, true);
  assert.ok(pool.calls.some(call => call.sql.includes("OFFSET $2")));
});

test("research knowledge list and delete are scoped to the signed-in account", async () => {
  const pool = createPool();
  const entries = await listNovaResearchKnowledge(pool, "OWNER@example.com", 999);
  assert.equal(entries.length, 1);
  const select = pool.calls.find(call => call.sql.includes("SELECT knowledge_id AS id"));
  assert.equal(select.params[0], "owner@example.com");
  assert.equal(select.params[1], 50);
  const deleted = await deleteNovaResearchKnowledge(pool, "OWNER@example.com", "00000000-0000-4000-8000-000000000001");
  assert.equal(deleted, true);
  const remove = pool.calls.find(call => call.sql.startsWith("DELETE FROM nova_research_knowledge"));
  assert.equal(remove.params[0], "owner@example.com");
});

test("research knowledge rejects missing identity and invalid IDs", async () => {
  const pool = createPool();
  await assert.rejects(saveNovaResearchKnowledge(pool, "", { query: "q", context: "evidence" }), /signed-in account/);
  await assert.rejects(listNovaResearchKnowledge(pool, ""), /signed-in account/);
  await assert.rejects(deleteNovaResearchKnowledge(pool, "owner@example.com", "not-an-id"), /valid knowledge ID/);
});

test("saved research retrieval ranks matching topics above unrelated entries", () => {
  const entries = [
    { query: "Nigerian university admission", context: "Admission requirements and application process." },
    { query: "Open-weight language models", context: "Model hosting and inference runtimes." },
    { query: "Phone video editing", context: "Editing tools and export settings." }
  ];
  const ranked = rankNovaResearchKnowledge(entries, "Explain open-weight model hosting", 2);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].query, "Open-weight language models");
  assert.deepEqual(rankNovaResearchKnowledge(entries, "hello", 5), []);
});
