# NOVA containment and isolated hosting design

## Security boundary

NOVA is hosted separately from KingA/S. Its model process is not the security boundary by itself. The trusted application gateway, operating-system/container policy, network policy, and a human-controlled approval process form the boundary.

The model receives no cloud-provider credentials, GitHub write token, Render API token, database administrator credential, SSH key, or host filesystem mount. It cannot edit its own policy, create credentials, open listeners, change firewall rules, provision paid resources, or access KingA/S production write paths.

## Required deployment topology

1. **NOVA gateway:** authenticates the user, applies request limits, constructs prompts, and validates tool calls.
2. **Model host:** a separate server running only the open-weight model. No public inference endpoint. The gateway reaches it through a private network or authenticated private tunnel.
3. **Research worker:** a disposable, non-root container for read-only public research. No host mounts, production credentials, or model-host control-plane access; strict CPU, memory, process, time, and output limits.
4. **Knowledge database:** a separate PostgreSQL database with account-scoped rows and a least-privilege application role. The model has no direct database credentials.
5. **Policy/approval broker:** a trusted control plane outside the model prompt and not editable by NOVA.

Do not put KingA/S and NOVA in the same service, container, database role, or deployment credentials.

## Network rules

- No public port for Ollama or the model API.
- Gateway-to-model traffic only over private networking or a mutually authenticated tunnel.
- Research sandbox egress denied by default. If public research is enabled, route it through a dedicated fetch proxy that permits only HTTP(S), validates DNS/IP on every redirect, blocks private/reserved IP ranges, caps response size, and times out.
- Sandbox cannot reach cloud metadata endpoints, internal admin ports, databases, SSH, Docker socket, or other private services.
- No arbitrary shell, browser automation, or general network tools for the model.
- Host firewall and cloud network rules must enforce these controls; application checks alone are insufficient.

## Container baseline

Run as non-root; drop Linux capabilities; enable no-new-privileges; use a read-only root filesystem; no privileged mode, host PID/network/IPC namespaces, Docker socket, or host mounts. Apply hard memory, CPU, PID, disk, task-duration, concurrency, and request-rate limits. Keep model weights on a dedicated data volume, separate from application source and credentials.

A container is not a perfect security boundary. Use a separate VM/server account and private network for stronger isolation.

## Autonomous action policy

The code policy is default-deny. The initial allowlist is limited to web research through a controlled fetch proxy, reading explicitly approved diagnostics, preparing patches in a scratch branch, and running tests in a disposable sandbox. Unknown actions are denied.

Always blocked for autonomous execution: production writes/deployments, secret changes, destructive data operations, device control, private-file access, host commands/filesystem access, firewall/security-policy changes, credential creation, and paid resource provisioning.

An approval request is not approval. Any future high-impact action must be approved outside the model by the account owner/operator, then executed by a separate trusted broker with a narrow, one-time capability. The model must never mint its own approval token.

## Kill switch and monitoring

An operator-controlled kill switch stops new tasks and revokes worker credentials/network access. Automatically stop tasks on time, memory, CPU, output, page-count, or tool-call limits. Log task start/end, action, policy decision, resource use, and errors; do not log secrets or full private prompts by default. Alert on repeated denials, unexpected network attempts, resource spikes, and failures. Maintain a recovery path to stop workers, isolate the model host, preserve audit logs, and restore known-good images.

## Initial hard ceilings

- One autonomous task at a time.
- Five tasks per hour.
- Five-minute task limit.
- Twenty tool calls per task.
- Eight research pages and four megabytes of retrieved page data per task.
- Twenty-thousand characters of output per task.

These are ceilings, not targets. Infrastructure must independently enforce CPU, memory, disk, and network quotas.

## Rollout

1. Keep work in the draft development branch.
2. Build and test gateway and policy code.
3. Provision a separate private model host only after explicit cost approval.
4. Deploy an isolated research sandbox with no production access.
5. Test denial cases, kill switch, resource limits, network restrictions, and recovery.
6. Only then connect the private model host to the NOVA gateway.

No server, GPU, paid resource, account, billing method, or production configuration is provisioned by this document.
