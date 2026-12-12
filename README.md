# KingA/S

KingA/S is a mobile-friendly AI assistant with General, Coding, Study, Research, Creative, and Writing modes.

## Features
- Responsive chat with streaming replies
- General assistant, coding, tutoring, research, creative, and writing modes
- Optional OpenAI Responses API integration with flagship reasoning and hosted live web search
- Existing Groq-compatible provider remains supported
- Source links from native OpenAI web search are appended to the answer
- Account-isolated cloud learning memory can be retrieved when relevant
- Browser-local conversation history and editable memory
- Knowledge Browser feed cache for recent supporting items
- Export chats as text
- Text/code file attachments (up to 500 KB)
- Server-side AI provider connection; API keys stay off the frontend

## AI provider configuration

The default remains the existing Groq-compatible provider. To use the optional OpenAI upgrade, configure these values privately in the Render service environment:

- `AI_PROVIDER=openai`
- `OPENAI_API_KEY`: an OpenAI API key (the existing `AI_API_KEY` remains reserved for the current Groq-compatible provider)
- `OPENAI_BASE_URL=https://api.openai.com/v1` (optional; the OpenAI endpoint defaults to this and is independent of the existing `AI_BASE_URL`)
- `OPENAI_MODEL=gpt-6.3-astra` (optional; this is the default in OpenAI mode and does not overwrite the existing provider's model)
- `OPENAI_REASONING_EFFORT=high` (optional)
- `AI_OPENAI_WEB_SEARCH=true` (optional; enabled by default in OpenAI mode)

When `AI_PROVIDER=openai`, KingA/S uses the OpenAI Responses API at `https://api.openai.com/v1/responses`, the hosted `web_search` tool, and the configured reasoning model. For ordinary turns it uses medium reasoning by default; explicit research/current-information turns use high reasoning unless overridden. The existing provider continues to use its Chat Completions-compatible route.

**API usage may incur charges and depends on the provider's account, rate limits, and billing settings. Do not enable a paid API or add a payment method without a parent/guardian reviewing and approving the costs.** Never put API keys in GitHub, browser JavaScript, or chat messages.

## Run locally or deploy
1. Use Node.js 18 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set the provider API key privately in your server environment.
5. Run `npm start` and open the hosted HTTPS URL.

## Render setup
Keep `AI_API_KEY`, `OPENAI_API_KEY`, Google credentials, database connection strings, and image-provider credentials private in Render's Environment settings. Never commit real secrets.

## Notes
- Cloud learning memory is scoped to the signed-in account and is retrieved only when relevant.
- The Knowledge Browser is a limited public-feed cache, not a complete copy of the internet; it refreshes every five minutes and its cache clears when the server restarts.
- Live AI responses and hosted web search depend on a correctly configured provider key and available quota.
- Image generation and video generation use separate provider integrations.
- Attachments currently support text/code files and image messages, not PDF or Word documents.
