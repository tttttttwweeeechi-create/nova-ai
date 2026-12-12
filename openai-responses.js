// OpenAI Responses API adapter for KingA/S.
// Provides first-party reasoning and hosted web search while preserving the
// app's existing Server-Sent Events contract used by the browser client.
function toResponsesContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content ?? "");
  return content.map(part => {
    if (part?.type === "text") return { type: "input_text", text: String(part.text || "") };
    if (part?.type === "image_url" && typeof part.image_url?.url === "string") {
      return { type: "input_image", image_url: part.image_url.url, detail: part.image_url.detail || "auto" };
    }
    return null;
  }).filter(Boolean);
}

function toResponsesInput(messages) {
  const instructions = [];
  const input = [];
  for (const message of Array.isArray(messages) ? messages : []) {
    const role = ["user", "assistant"].includes(message?.role) ? message.role : "user";
    if (message?.role === "system" || message?.role === "developer") {
      instructions.push(typeof message.content === "string" ? message.content : JSON.stringify(message.content));
      continue;
    }
    input.push({ role, content: toResponsesContent(message?.content) });
  }
  return { instructions: instructions.join("\n\n"), input };
}

function chatDelta(value) {
  return "data: " + JSON.stringify({ choices: [{ delta: { content: value } }] }) + "\n\n";
}

export async function fetchOpenAIResponses({
  url, headers, body, signal, fetchImpl = fetch, enableWebSearch = true
}) {
  const { instructions, input } = toResponsesInput(body?.messages);
  const request = {
    model: body?.model || "gpt-6.3-astra",
    instructions,
    input,
    stream: true,
    store: false,
    max_output_tokens: Number(body?.max_completion_tokens) || 4096,
    reasoning: { effort: body?.reasoning_effort || "high" }
  };
  if (enableWebSearch) {
    request.tools = [{ type: "web_search", search_context_size: "medium" }];
    request.tool_choice = "auto";
  }

  const upstream = await fetchImpl(url, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify(request)
  });
  if (!upstream.ok || !upstream.body) return { response: upstream, model: request.model, usedFallback: false };

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const citations = new Map();
  const stream = new ReadableStream({
    async start(controller) {
      let buffer = "";
      const emit = rawEvent => {
        const dataText = rawEvent.split(/\r?\n/)
          .filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).trim())
          .join("\n");
        if (!dataText || dataText === "[DONE]") return;
        let event;
        try { event = JSON.parse(dataText); } catch { return; }
        if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
          controller.enqueue(encoder.encode(chatDelta(event.delta)));
        } else if (event.type === "response.completed" && event.response?.usage) {
          controller.enqueue(encoder.encode("data: " + JSON.stringify({ kingas_usage: event.response.usage }) + "\\n\\n"));
        } else if (event.type === "response.output_text.annotation.added") {
          const annotation = event.annotation || {};
          if (annotation.type === "url_citation" && annotation.url) {
            citations.set(annotation.url, { title: annotation.title || annotation.url, url: annotation.url });
          }
        } else if (event.type === "response.failed" || event.type === "error") {
          const detail = event.response?.error?.message || event.error?.message || "The OpenAI response failed.";
          controller.enqueue(encoder.encode("data: " + JSON.stringify({ error: detail.slice(0, 400) }) + "\n\n"));
        }
      };
      try {
        for await (const chunk of upstream.body) {
          buffer += decoder.decode(chunk, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() || "";
          for (const event of events) emit(event);
        }
        buffer += decoder.decode();
        if (buffer.trim()) emit(buffer);
        if (citations.size) {
          const sources = [...citations.values()].map(source => ({
            title: source.title,
            url: source.url,
            snippet: "",
            source: (() => { try { return new URL(source.url).hostname; } catch { return "Unknown source"; } })(),
            published: null,
            fetchedAt: new Date().toISOString()
          }));
          controller.enqueue(encoder.encode("data: " + JSON.stringify({ kingas_sources: sources }) + "\n\n"));
          const sourceText = "\n\nSources:\n" + sources
            .map((source, index) => (index + 1) + ". " + source.title + " — " + source.url)
            .join("\n");
          controller.enqueue(encoder.encode(chatDelta(sourceText)));
        }
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (error) {
        controller.enqueue(encoder.encode("data: " + JSON.stringify({
          error: String(error?.message || "The OpenAI response stream ended unexpectedly.").slice(0, 300)
        }) + "\n\n"));
        controller.close();
      }
    }
  });
  return {
    response: new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    model: request.model,
    usedFallback: false
  };
}
