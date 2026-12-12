import test from "node:test";
import assert from "node:assert/strict";
import { unwrapSearchUrl } from "./research.js";

test("keeps a direct safe HTTP(S) search result URL", () => {
  assert.equal(unwrapSearchUrl("https://example.com/story"), "https://example.com/story");
});

test("unwraps DuckDuckGo redirect URLs", () => {
  const target = encodeURIComponent("https://example.com/article?id=4");
  assert.equal(unwrapSearchUrl("https://duckduckgo.com/l/?uddg=" + target), "https://example.com/article?id=4");
});

test("unwraps a search URL parameter", () => {
  const target = encodeURIComponent("https://example.org/news");
  assert.equal(unwrapSearchUrl("https://www.bing.com/redirect?url=" + target), "https://example.org/news");
});

test("rejects unsafe schemes, credentials, and malformed URLs", () => {
  assert.equal(unwrapSearchUrl("javascript:alert(1)"), null);
  assert.equal(unwrapSearchUrl("https://user:pass@example.com"), null);
  assert.equal(unwrapSearchUrl("not a url"), null);
});

test("resolves protocol-relative search redirect links against the provider origin", () => {
  const target = encodeURIComponent("https://example.net/page");
  assert.equal(unwrapSearchUrl("//duckduckgo.com/l/?uddg=" + target, "https://html.duckduckgo.com"), "https://example.net/page");
});
