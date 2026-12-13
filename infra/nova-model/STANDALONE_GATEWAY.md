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
