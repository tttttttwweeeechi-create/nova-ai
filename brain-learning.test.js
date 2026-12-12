import test from "node:test";
import assert from "node:assert/strict";
import { normalizeResearchSources, assessEvidenceCoverage, buildEvidenceReviewInstructions } from "./brain-learning.js";

test("normalizes safe source records and deduplicates URLs", () => {
  const items = normalizeResearchSources([
    { title: "Example", url: "https://www.example.org/a", snippet: "Evidence" },
    { title: "Duplicate", url: "https://www.example.org/a" },
    { title: "Unsafe", url: "javascript:alert(1)" },
    { title: "Credentials", url: "https://user:pass@example.org/" }
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].source, "example.org");
  assert.equal(items[0].snippet, "Evidence");
});

test("does not call one domain independently corroborated", () => {
  const review = assessEvidenceCoverage([
    { title: "A", url: "https://news.example/a" },
    { title: "B", url: "https://www.news.example/b" }
  ]);
  assert.equal(review.distinctDomainCount, 1);
  assert.equal(review.status, "single_domain_only");
});

test("recognizes multiple domains without claiming proof", () => {
  const review = assessEvidenceCoverage([
    { title: "A", url: "https://one.example/a" },
    { title: "B", url: "https://two.example/b" }
  ]);
  assert.equal(review.status, "multiple_independent_domains");
  assert.match(buildEvidenceReviewInstructions(review), /not automatic proof/);
});

test("empty evidence explicitly prevents verification claims", () => {
  const review = assessEvidenceCoverage([]);
  assert.equal(review.status, "no_readable_sources");
  assert.match(buildEvidenceReviewInstructions(review), /Do not claim that live facts were verified/);
});
