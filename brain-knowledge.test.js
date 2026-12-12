import test from "node:test";
import assert from "node:assert/strict";
import { cleanKnowledgeItem, mergeKnowledgeItems, rankKnowledgeItems } from "./brain-knowledge.js";

test("cleans source records and preserves provenance timestamps", () => {
  const item = cleanKnowledgeItem({
    title: "AI research update",
    url: "https://example.org/article",
    snippet: "A short summary",
    source: "Example News",
    published: "2026-12-10T12:00:00Z",
    fetchedAt: "2026-12-12T12:00:00Z"
  });
  assert.equal(item.source, "Example News");
  assert.equal(item.published, "2026-12-10T12:00:00.000Z");
  assert.equal(item.fetchedAt, "2026-12-12T12:00:00.000Z");
});

test("rejects unsafe or malformed source URLs", () => {
  assert.equal(cleanKnowledgeItem({ title: "bad", url: "javascript:alert(1)" }), null);
  assert.equal(cleanKnowledgeItem({ title: "bad", url: "https://user:pass@example.org/" }), null);
  assert.equal(cleanKnowledgeItem({ title: "missing url" }), null);
});

test("merges duplicate URLs and keeps the latest fetched copy", () => {
  const merged = mergeKnowledgeItems(
    [{ title: "Old title", url: "https://example.org/a", fetchedAt: "2026-12-01T00:00:00Z" }],
    [{ title: "New title", url: "https://example.org/a", fetchedAt: "2026-12-12T00:00:00Z" }]
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].title, "New title");
});

test("ranks matching knowledge and returns source metadata", () => {
  const items = [
    { title: "Cooking rice", snippet: "Food guide", source: "Home", url: "https://example.org/food", fetchedAt: "2026-12-12T00:00:00Z" },
    { title: "New AI safety research", snippet: "Research about safer AI systems", source: "Science Desk", url: "https://example.org/ai", fetchedAt: "2026-12-12T00:00:00Z" }
  ];
  const result = rankKnowledgeItems("AI safety research", items, 3);
  assert.equal(result[0].url, "https://example.org/ai");
  assert.equal(result[0].source, "Science Desk");
});

test("empty or generic queries do not return arbitrary knowledge", () => {
  assert.deepEqual(rankKnowledgeItems("what is this", [{ title: "anything" }]), []);
});
