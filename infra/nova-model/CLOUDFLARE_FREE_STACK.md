# NOVA Cloudflare free-stack evaluation

Status: evaluated as the preferred candidate for Stages 1–2; NOT provisioned or deployed.

## Why this candidate

Cloudflare Workers AI documents a free Workers allocation of 10,000 Neurons per day. Requests that exceed the free allocation fail unless the account is moved to a paid plan. Some model IDs require paid billing, so NOVA must use only a model explicitly available under Workers Free and must fail closed when quota is exhausted.

Cloudflare D1 documents a Workers Free allocation of 5 GB total storage, 5 million rows read per day, and 100,000 rows written per day. D1 scales to zero and is suitable for a small prototype memory store.

Workers AI provides an OpenAI-compatible Chat Completions endpoint, matching NOVA's existing provider adapter shape.

## Proposed topology

- Cloudflare Worker: separate NOVA gateway and static interface.
- Workers AI binding/API: hosted model inference, configured only for a verified free model.
- D1: separate NOVA memory database.
- KingA/S: no dependency, no shared database, no production writes.
- Handoff: manual export only; no direct connection into a ChatGPT conversation.

## Required safeguards

- No billing activation, paid plan, prepaid credits, or paid-only model.
- Set hard usage limits and fail closed at free quota exhaustion.
- Use synthetic prompts only for initial live model evaluation.
- Do not send private memories, account details, credentials, or KingA/S data to the hosted model.
- Keep NOVA access token and Cloudflare API credentials in platform secrets, never in source control or chat.
- D1 stores only memories the user explicitly chooses to save; provide deletion.
- Preserve approval gates, read-only diagnostics, kill switch, audit logs, and production separation.
- Do not create an account or accept provider terms on the user's behalf. If account eligibility or age terms require an adult, an appropriate parent/guardian must manage that account; do not bypass eligibility rules.

## Compatibility notes

Workers AI documents an OpenAI-compatible endpoint at:
`https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1`
with `/chat/completions`. The model name is supplied in the request body. The exact model must be checked in the current model catalog and must not be a paid-only model.

The existing Express + PostgreSQL standalone gateway is not directly deployable as a Cloudflare Worker. Stage 2 therefore requires a Worker-native gateway and D1 storage adapter, with tests proving equivalent auth, quotas, memory ownership/deletion, and containment behavior. Do not simply point the current PostgreSQL connection at D1.

## Official documentation checked

- Workers AI overview: https://developers.cloudflare.com/workers-ai/
- Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Workers AI OpenAI compatibility: https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Render free plan limitations: https://render.com/docs/free

## Current conclusion

This is the strongest candidate found for a $0 prototype because model inference, gateway hosting, and a small persistent database can share a free developer platform. It is not an always-on dedicated GPU, does not guarantee unlimited inference, and has not yet been deployed or tested with a live model.
