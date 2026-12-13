# NOVA standalone gateway

NOVA has a separate Node.js entry point: `node nova-server.js`. The KingA/S entry point no longer mounts NOVA routes.

## Required environment

- `NOVA_ACCESS_TOKEN`: a unique random secret of at least 32 characters. Store it only in the NOVA hosting service's secret environment and enter it only in NOVA's access-token field. Never reuse a KingA/S password or API key.
- `NOVA_OWNER_EMAIL`: optional account label used to scope NOVA's private memory. Defaults to `owner@nova.local`.
- `NOVA_DATABASE_URL`: optional dedicated NOVA PostgreSQL database. It must not equal KingA/S `DATABASE_URL`. If absent, memory reports unavailable rather than using KingA/S storage.
- `NOVA_AI_PROVIDER`, `NOVA_AI_BASE_URL`, `NOVA_AI_MODEL`, and optional `NOVA_AI_API_KEY`: model connection settings.

## Run

```sh
npm install
node nova-server.js
```

The service exposes `/health`, `/` (NOVA interface), and authenticated `/api/nova/*` routes. The UI keeps the NOVA access token in sessionStorage for the current browser tab only. Use HTTPS in any hosted deployment. Do not enable permissive cross-origin access.

## Isolation status

- NOVA is a distinct process entry point and does not mount inside KingA/S.
- NOVA can use only a separately configured database. It refuses an identical KingA/S database URL.
- The model endpoint and token must be configured separately.
- This code does not provision infrastructure, create a separate cloud account/VM, or enforce host-level network isolation. Those remain deployment requirements.
- No autonomous worker or KingA/S diagnostics bridge is enabled by this gateway yet.

## Bounded capabilities

- `POST /api/nova/research` accepts an explicit user question only. It uses free public search fallbacks, no configured paid search API keys, one concurrent task, five requests per process-hour, a 30-second timeout, at most eight pages, a 375 KB page cap, and a 1 MB search-response cap (4 MB combined upper bound). The process-local hourly counter resets on restart, so it is a prototype quota, not a durable billing or abuse control.
- `GET /api/nova/bridge/kingas/health` reads only the public `/health` status. It requires `NOVA_CONTAINMENT_ENABLED=true`, `NOVA_KINGAS_DIAGNOSTICS_APPROVED=true`, `NOVA_KINGAS_HEALTH_URL`, and an exact matching `NOVA_KINGAS_HEALTH_HOST`. Only HTTPS is accepted, redirects are not followed, DNS results must all be public, and the response is reduced to an allowlisted status. It does not read admin diagnostics, user data, databases, or production logs.
- `POST /api/nova/bridge/handoff` returns a bounded `nova-handoff-v1` packet. Its delivery mode is `manual-export`; it is not automatically sent to ChatGPT or another assistant.

Set `NOVA_KILL_SWITCH=true` to deny bounded research and the diagnostics bridge. These switches do not create a background worker. No autonomous worker runs on a free sleeping web tier.
