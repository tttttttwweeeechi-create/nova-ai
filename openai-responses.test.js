import test from "node:test";
import assert from "node:assert/strict";
import { fetchOpenAIResponses } from "./openai-responses.js";

test("uses the Responses API, enables hosted web search, and preserves streaming text and citations", async () => {
  const encoder = new TextEncoder();
  const events = [
    { type: "response.output_text.delta", delta: "The latest result is " },
    { type: "response.output_text.delta", delta: "verified." },
    { type: "response.output_text.annotation.added", annotation: {
      type: "url_citation", title: "Example source", url: "https://example.com/article"
    }}
  ].map(event => "data: " + JSON.stringify(event) + "\n\n").join("") + "data: [DONE]\n\n";
  let request;
  const mockFetch = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(events));
        controller.close();
      }
    }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
  };
  const result = await fetchOpenAIResponses({
    url: "https://api.openai.com/v1/responses",
    headers: { Authorization: "Bearer test" },
    body: {
      model: "gpt-6.3-astra",
      messages: [
        { role: "system", content: "You are KingA/S." },
        { role: "user", content: "Search the web for this topic." }
      ],
      max_completion_tokens: 2000,
      reasoning_effort: "high"
    },
    fetchImpl: mockFetch
  });
  assert.equal(request.url, "https://api.openai.com/v1/responses");
  assert.equal(request.body.model, "gpt-6.3-astra");
  assert.equal(request.body.reasoning.effort, "high");
  assert.deepEqual(request.body.tools, [{ type: "web_search", search_context_size: "medium" }]);
  assert.equal(request.body.instructions, "You are KingA/S.");
  const reader = result.response.body.getReader();
  let output = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    output += new TextDecoder().decode(value);
  }
  assert.match(output, /The latest result is /);
  assert.match(output, /verified\./);
  assert.match(output, /Sources:/);
  assert.match(output, /https:\/\/example\.com\/article/);
  assert.match(output, /"kingas_sources":\[\{"title":"Example source","url":"https:\/\/example\.com\/article"/);
  assert.match(output, /\[DONE\]/);
});

test("converts image messages into Responses API input_image parts", async () => {
  const encoder = new TextEncoder();
  let requestBody;
  const mockFetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode("data: " + JSON.stringify({ type: "response.output_text.delta", delta: "ok" }) + "\n\n"));
        controller.close();
      }
    }), { status: 200 });
  };
  await fetchOpenAIResponses({
    url: "https://api.openai.com/v1/responses",
    headers: {},
    body: { model: "gpt-6.3-astra", messages: [
      { role: "user", content: [{ type: "text", text: "Describe this." }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA", detail: "auto" } }] }
    ] },
    fetchImpl: mockFetch,
    enableWebSearch: false
  });
  assert.deepEqual(requestBody.input[0].content[0], { type: "input_text", text: "Describe this." });
  assert.deepEqual(requestBody.input[0].content[1], { type: "input_image", image_url: "data:image/png;base64,AAAA", detail: "auto" });
  assert.equal(requestBody.tools, undefined);
});
