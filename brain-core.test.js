import test from "node:test";
import assert from "node:assert/strict";
import { buildBrainInstructions, classifyIntent, rankRelevantMemories } from "./brain-core.js";

test("routes code and debugging questions to coding", () => {
  assert.equal(classifyIntent("Debug this JavaScript API error").route, "coding");
});
test("routes current events to research", () => {
  assert.equal(classifyIntent("Search for the latest AI news today").route, "research");
});
test("routes learning questions to learning", () => {
  assert.equal(classifyIntent("Explain photosynthesis").route, "learning");
});
test("routes architecture planning to planning", () => {
  assert.equal(classifyIntent("Design an architecture roadmap").route, "planning");
});
test("memory ranking prioritizes relevant titles over unrelated recent entries", () => {
  const entries = [
    { title: "Favourite food", domain: "personal", lesson: "Likes rice", created_at: new Date().toISOString() },
    { title: "KingAS deployment", domain: "coding", lesson: "Render and Node server", created_at: "2025-01-01" },
    { title: "Math notes", domain: "school", lesson: "Algebra practice", created_at: new Date().toISOString() }
  ];
  assert.equal(rankRelevantMemories("KingAS deployment", entries, 2)[0].title, "KingAS deployment");
});
test("does not return memories for a query with no meaningful tokens", () => {
  assert.deepEqual(rankRelevantMemories("what is this", [{ title: "Anything" }]), []);
});
test("brain instructions include untrusted-data and truth safeguards", () => {
  const prompt = buildBrainInstructions(classifyIntent("write code"));
  assert.match(prompt, /Truth before agreement/);
  assert.match(prompt, /untrusted data/);
  assert.match(prompt, /CODING ROUTE/);
});
