# Nova Control — isolated read-only preview

This folder is a separate service. It does not change the root KingA/S app or its Render URL.

## What it currently does
- Serves the dashboard at /
- Protects the API with HTTP Basic authentication
- Keeps the Render API key server-side
- Reads one fixed Render service and its latest five deploys
- Checks the existing KingA/S /health endpoint
- Exposes /healthz for this control service

## Required environment variables
Set these on a separate Render Web Service whose Root Directory is `platform`:
- `RENDER_API_KEY`: scoped Render API key with read-only access to Services and Deploys (and Logs only if added later).
- `RENDER_SERVICE_ID`: the KingA/S Render service ID.
- `KINGAS_SERVICE_URL`: existing production URL.
- `CONTROL_PANEL_USER`: a unique dashboard username.
- `CONTROL_PANEL_PASSWORD`: a long, unique password (at least 24 random characters).
- `PORT`: Render supplies this automatically; default is 10000.

Build command: `npm install`
Start command: `npm start`
Health check path: `/healthz`

Do not use a broad API key with write permissions. Never commit credentials or send them in chat.

## Current safety boundary
This backend is read-only. It has no deploy, cancel, rollback, environment-variable write, or service mutation routes. The Render API key is never returned to the browser. Add write actions only after explicit review, confirmation UX, and audit logging.
