import test from "node:test";
import assert from "node:assert/strict";
import { extractGroqCitationSources } from "./provider-citations.js";

test("extracts explicit provider URL citation annotations", () => {
  const result = extractGroqCitationSources({
    annotations: [
      { type: "url_citation", url_citation: { title: "Example", url: "https://example.com/page" } },
      { type: "url_citation", url_citation: { title: "Other", url: "https://news.example.org/story" } }
    ]
  });
  assert.equal(result.length, 2);
  assert.equal(result[0].title, "Example");
  assert.equal(result[0].source, "example.com");
});

test("supports citations attached to text content parts and deduplicates URLs", () => {
  const result = extractGroqCitationSources({
    content: [{ type: "text", annotations: [
      { type: "url_citation", url: "https://example.com/a", title: "A" },
      { type: "url_citation", url: "https://example.com/a", title: "A duplicate" }
    ] }]
  });
  assert.equal(result.length, 1);
});

test("rejects unsafe, malformed, and non-HTTP citation URLs", () => {
  const result = extractGroqCitationSources({ annotations: [
    { type: "url_citation", url: "javascript:alert(1)" },
    { type: "url_citation", url: "https://user:pass@example.com/private" },
    { type: "url_citation", url: "not a url" }
  ] });
  assert.deepEqual(result, []);
});

test("ignores citation-like text without a structured URL annotation", () => {
  assert.deepEqual(extractGroqCitationSources({ content: "Source 〖1†L1-L2〗" }), []);
});
