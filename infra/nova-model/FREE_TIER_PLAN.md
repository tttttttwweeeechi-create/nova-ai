# NOVA zero-budget hosting plan

## Non-negotiable budget rule

NOVA must remain at $0 / ₦0 recurring spend unless the owner later makes a separate, informed decision. Do not add a payment method, activate paid compute, enable usage-based billing, or create a paid resource. If a provider requires billing details or a paid tier to continue, stop and leave that component unprovisioned.

## What free hosting can and cannot do

A free web-service tier can host a prototype gateway or dashboard, but it is not a dependable always-on autonomous server.

For example, Render's free web services:
- spin down after 15 minutes without inbound traffic and take about a minute to wake;
- have ephemeral local filesystems, so local file changes are lost on restarts, redeploys, and spin-down;
- do not support background workers, one-off jobs, persistent disks, or private network traffic;
- have monthly usage limits, and can be suspended when included limits are exhausted.

Render's free Postgres is temporary (30 days), so it must not be the only long-term memory store for NOVA.

Hugging Face Spaces' free static hosting is suitable for a static interface, not a private always-on model server. Do not assume free CPU model inference or free GPU capacity is available for an unattended production service.

## Zero-budget staged architecture

1. **Development and tests:** keep source code, tests, and configuration in the existing draft development branch. CI runs automated tests without touching KingA/S production.
2. **Static interface:** a static NOVA UI can be hosted on a free static-site tier. It must not contain secrets.
3. **Gateway prototype:** use a free web-service tier only for a non-critical demo. Expect cold starts and possible interruptions. Do not run unattended background jobs there.
4. **Memory:** use only a genuinely free persistent store whose retention and export guarantees have been checked. Until one is selected and verified, keep memory exportable and do not claim it is durable. Never rely on Render Free Postgres as permanent storage.
5. **Model:** prefer a local open-weight model for development/testing or an explicitly free inference allowance with clear quotas. Local model execution means it runs on the machine hosting it; it must not silently use the user's phone. Do not claim an independent hosted model exists until a separate host is actually running.
6. **Research:** start with user-triggered, bounded research requests in the prototype. Do not promise continuous autonomous background research on a sleeping free web service.
7. **KingA/S bridge:** begin with read-only, explicitly approved health/diagnostic data. Keep the bridge disabled until authentication, origin restrictions, data minimization, and audit tests pass. No production write access.
8. **AI-to-AI reporting:** implement a queued/exportable report format first. A direct live bridge to another AI requires a configured endpoint and may require a paid API; never assume this is free or that NOVA can enter the user's current ChatGPT conversation.

## Safety and reliability

- Keep NOVA separate from KingA/S production, its database, and its deployment credentials.
- Default-deny all tools. Allow only bounded research over public pages, approved read-only diagnostics, patch preparation in a scratch branch, and isolated tests.
- No model-held credentials, shell access, host filesystem access, phone control, private-file access, production writes, deployment, secret changes, or paid provisioning.
- Keep a human-controlled kill switch and audit trail.
- Treat provider quotas, sleep, resets, data retention, and service availability as hard limits, not as minor inconveniences.

## Honest status labels

Use these labels in the UI and docs:
- **Built:** code exists and tests pass.
- **Configured:** required service settings are present.
- **Running:** a real deployment has been checked.
- **Persistent:** storage retention has been verified.
- **Autonomous:** a background worker is actually running under enforced limits.

Do not describe a component as running, persistent, or autonomous merely because its code or deployment template exists.

## Rollout

Keep the current NOVA pull request draft and unmerged. Implement and test the free-first prototype in development. Do not modify the live KingA/S service or URL. Any later deployment must be separately reviewed, and any paid step requires explicit approval.
