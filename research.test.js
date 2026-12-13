import test from "node:test";
import assert from "node:assert/strict";
import { researchQueryForMessage, detectResearchIntent, isPublicIPv4, isPublicIPv6, readXmlTag, researchForMessage, extractPublishedDate, diversifySearchResults, readResponseTextBounded } from "./research.js";

test("research search query removes output instructions", async () => {
  const { researchQueryForMessage } = await import("./research.js");
  const result = researchQueryForMessage("Research the latest AI developments and give me five sources with working links and publication dates.");
  assert.match(result, /AI developments/i);
  assert.doesNotMatch(result, /give me five sources|working links|publication dates/i);
});
test("detects explicit web requests", () => {
  assert.equal(detectResearchIntent("Search the web for the latest AI news"), true);
});
test("detects current-information questions", () => {
  assert.equal(detectResearchIntent("Who won the match today?"), true);
  assert.equal(detectResearchIntent("What is the current exchange rate?"), true);
  assert.equal(detectResearchIntent("Who is the CEO of Nvidia?"), true);
});
test("does not browse for ordinary stable questions", () => {
  assert.equal(detectResearchIntent("Explain photosynthesis"), false);
});
test("blocks private and special-use IPv4 ranges", () => {
  for (const ip of ["127.0.0.1","10.0.0.1","192.168.1.1","169.254.1.1","100.64.0.1","198.51.100.2","203.0.113.4","224.0.0.1"])
    assert.equal(isPublicIPv4(ip), false, ip);
  assert.equal(isPublicIPv4("1.1.1.1"), true);
});
test("allows only global IPv6 and blocks special ranges", () => {
  assert.equal(isPublicIPv6("2606:4700:4700::1111"), true);
  assert.equal(isPublicIPv6("3fff::1"), true);
  for (const ip of ["::1","fc00::1","fe80::1","2001:db8::1","2002::1","::ffff:127.0.0.1"])
    assert.equal(isPublicIPv6(ip), false, ip);
});

test("extracts multiline RSS XML tags and CDATA safely", () => {
  const xml = "<item><title>\n<![CDATA[Latest AI news]]>\n</title></item>";
  assert.equal(readXmlTag(xml, "title"), "\n<![CDATA[Latest AI news]]>\n");
});

test("a previous web request does not force later ordinary messages to browse", async () => {
  const result = await researchForMessage([
    { role: "user", content: "Search the web for the latest AI news" },
    { role: "assistant", content: "Here are the results." },
    { role: "user", content: "Explain photosynthesis" }
  ]);
  assert.equal(result.attempted, false);
});

test("extracts publication dates only from explicit page metadata", () => {
  assert.equal(extractPublishedDate('<meta property="article:published_time" content="2026-12-11T10:00:00Z">'), "2026-12-11");
  assert.equal(extractPublishedDate("<html><title>AI news</title></html>"), null);
});

test("search candidates are diversified across providers and publishers", () => {
  const items = [
    { provider: "Google News RSS", url: "https://a.example/story/1" },
    { provider: "Google News RSS", url: "https://a.example/story/2" },
    { provider: "Bing RSS", url: "https://b.example/article/1" },
    { provider: "DuckDuckGo", url: "https://c.example/post/1" }
  ];
  const result = diversifySearchResults(items);
  assert.equal(result[0].url, "https://a.example/story/1");
  assert.equal(result[1].url, "https://b.example/article/1");
  assert.equal(result[2].url, "https://c.example/post/1");
  assert.equal(result[3].url, "https://a.example/story/2");
});

test("search response reader stops and cancels a stream once its byte budget is exceeded", async () => {
  let cancelled = false;
  const chunks = [new Uint8Array(6), new Uint8Array(6)];
  const response = {
    headers: { get: () => null },
    body: {
      getReader() {
        let index = 0;
        return {
          async read() {
            if (index >= chunks.length) return { done: true };
            return { done: false, value: chunks[index++] };
          },
          async cancel() { cancelled = true; },
          releaseLock() {}
        };
      }
    }
  };
  await assert.rejects(readResponseTextBounded(response, 10), /byte limit/);
  assert.equal(cancelled, true);
});

test("search response reader rejects oversized declared content length without reading", async () => {
  let read = false;
  const response = {
    headers: { get: () => "100" },
    body: { getReader() { read = true; throw new Error("should not read"); } }
  };
  await assert.rejects(readResponseTextBounded(response, 10), /byte limit/);
  assert.equal(read, false);
});
