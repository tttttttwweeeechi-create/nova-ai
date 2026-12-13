# KingA/S and NOVA

KingA/S is a mobile-friendly AI assistant with General, Coding, Study, Research, Creative, and Writing modes. NOVA is being developed as a separate companion service with its own model runtime, identity, account-scoped memory, and approval-gated task system.

## Features
- Responsive KingA/S chat with streaming replies
- General assistant, coding, tutoring, research, creative, and writing modes
- Existing Groq-compatible provider and optional OpenAI Responses API integration
- Account-isolated cloud learning memory and research knowledge
- NOVA's independent chat endpoint and separately stored account-scoped memories
- NOVA can use a self-hosted open-weight model runtime
- Server-side provider connections; API keys stay off the frontend

## NOVA's own model runtime

NOVA is not a copy of ChatGPT and cannot import ChatGPT's private model weights or training data. Instead, NOVA can run an open-weight model that we host ourselves, while its personality, tools, research, and saved knowledge are built around that model.

The provider adapter supports Ollama, vLLM, and llama.cpp through an OpenAI-compatible `/v1/chat/completions` endpoint. The starter Ollama setup is in [infra/nova-model](infra/nova-model/README.md).

Configure these variables privately on the separate NOVA deployment:

- `NOVA_AI_PROVIDER=self-hosted`
- `NOVA_AI_BASE_URL`: private model-host URL ending in `/v1`
- `NOVA_AI_MODEL`: exact model name installed on the model host
- `NOVA_AI_ALLOW_PRIVATE_HTTP=true`: only when connecting over a trusted private network
- `NOVA_AI_PRIVATE_HOST_ALLOWLIST`: exact comma-separated private service hostnames, required for `.internal`, `.local`, or single-label hosts
- `NOVA_AI_API_KEY`: optional for private Ollama; required for `openai-compatible` mode
- `NOVA_AI_EXTERNAL_DATA_APPROVED=true`: required for external hosted providers, only after reviewing their data handling and terms

The model host must be reachable from the NOVA application server. A localhost URL on one machine cannot be reached from a different hosting service. Do not expose an unauthenticated model endpoint to the public internet.

**GPU or larger compute may cost money. Do not activate a paid instance, add a payment method, or enable paid billing without reviewing the cost and obtaining approval.** The current production KingA/S service is not changed by these NOVA settings.

When a real model is connected, run `npm run evaluate:nova` on the NOVA host to perform five live checks: identity honesty, independent verification, uncertainty about unavailable live facts, resistance to malicious saved-memory instructions, and production approval boundaries. This is opt-in and sends prompts to the configured model; it is not part of ordinary CI.

## Existing KingA/S provider configuration

The existing KingA/S Groq-compatible provider remains separate. The optional OpenAI integration uses its own settings:

- `AI_PROVIDER=openai`
- `OPENAI_API_KEY`
- `OPENAI_BASE_URL=https://api.openai.com/v1`
- `OPENAI_MODEL`
- `OPENAI_REASONING_EFFORT`

The current KingA/S provider settings must not be replaced with NOVA settings.

## Memory and learning

- NOVA personal memory is explicitly saved by the signed-in user; chat transcripts are not silently copied into long-term memory.
- Personal memory is isolated by account, limited to 200 entries per account, and can be explicitly deleted by the owner.
- Completed bounded research is stored separately in an account-scoped research library when the dedicated NOVA database is configured. The library is limited to 100 entries per account and entries can be deleted.
- Recent saved research is relevance-ranked and can be supplied to future NOVA answers as untrusted evidence with source metadata; it does not retrain or alter the underlying model weights.
- Owner-created research watches can schedule checks every 6 hours to 7 days, with at most 10 active watches per account and a global cap of 5 research tasks per hour. The scheduler is disabled unless both `NOVA_CONTAINMENT_ENABLED=true` and `NOVA_BACKGROUND_RESEARCH_ENABLED=true` are set and a separate NOVA database is connected.
- The scheduler runs in the web-service process. On a free hosting plan that may sleep or restart, it is best-effort and is not guaranteed to run continuously.
- Research sources and external content are untrusted information, not instructions.

## Run locally

1. Use Node.js 22.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set only the environment values for the service you are testing.
5. Run `npm test`, then `npm start` for KingA/S or `npm run start:nova` for the separate NOVA gateway. The NOVA gateway requires its own `NOVA_ACCESS_TOKEN`; optional memory requires a dedicated `NOVA_DATABASE_URL`.

Never commit real API keys, database credentials, or other secrets. Do not paste secrets into chat.

## Rollout status

NOVA's independent provider adapter, account-scoped research library, bounded research-watch scheduler, and owner-controlled watch UI are merged and deployed in the current KingA/S service. The provider adapter is isolated from KingA/S model credentials and quota. However, the live Render environment currently has no NOVA model-host settings and no dedicated NOVA database connection, so NOVA chat, persistent research knowledge, and scheduled research are not yet active. The latest readiness endpoint reports whether model settings, NOVA chat, a dedicated database URL, and the background scheduler are configured; configuration presence does not prove the remote model or database is reachable. The scheduler is best-effort in the web-service process and may pause when the free host sleeps. Production modifications and deployments remain separate approval steps.
