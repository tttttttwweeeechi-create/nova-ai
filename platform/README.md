# Nova Control — isolated read-only preview

This folder is a separate service. It does not change the root KingA/S app or its Render URL.

## Features
- Serves the private dashboard at /
- Uses a login form and signed, HttpOnly, Secure, SameSite=Strict session cookie
- Rate-limits failed logins
- Keeps the Render API key server-side
- Reads one fixed Render service and its latest five deployments
- Checks the existing KingA/S /health endpoint
- Exposes /healthz for the control service

## Deploy as a separate Render Web Service
- Repository: this GitHub repository
- Branch: `platform-control-panel`
- Root Directory: `platform`
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/healthz`
- Plan: Free for the initial preview

## Required environment variables
- `RENDER_API_KEY`: scoped Render API key with **read-only** access to Services and Deploys only.
- `RENDER_SERVICE_ID`: `srv-dcdv5ldbedkc73ahvs2g`
- `KINGAS_SERVICE_URL`: `https://nova-ai-5dms.onrender.com`
- `CONTROL_PANEL_USER`: a unique dashboard username.
- `CONTROL_PANEL_PASSWORD`: a long, unique password (at least 24 random characters).
- `CONTROL_PANEL_SESSION_SECRET`: a separate random secret (at least 32 random characters).
- `PORT`: Render supplies this automatically.

Create the Render API key in Render Account Settings. Choose the KingA/S workspace and grant only read access to Services and Deploys. Never paste the key into chat, commit it, or place it in browser code. Enter all values directly into the new Nova Control service's Environment settings.

## Current safety boundary
This backend is read-only. It has no deploy, cancel, rollback, environment-variable write, or service mutation routes. The Render API key is never returned to the browser. The existing KingA/S service and URL are not modified.
