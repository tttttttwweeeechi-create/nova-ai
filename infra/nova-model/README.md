# NOVA self-hosted model runtime

This folder provides a starting point for running an open-weight model with Ollama.
NOVA's Node server remains the application; Ollama is the separate model runtime.

## Start the model host

1. Install Docker Engine and the Docker Compose plugin on a machine with enough RAM/compute for your chosen model.
2. From this folder, run `docker compose up -d`.
3. Pull a model only after checking its hardware requirements and licence. A small example is:

   `docker compose exec ollama ollama pull qwen3:4b`

4. Test it on the model host with:

   `docker compose exec ollama ollama run qwen3:4b`

The compose file publishes no host port; port 11434 is exposed only to containers attached to its private Docker network. A separate NOVA gateway must join a deliberately configured private network to reach it. Never expose port 11434 directly to the public internet.

## Connect NOVA

Set these values in the NOVA server's private environment (not in GitHub or the browser):

- `NOVA_AI_PROVIDER=self-hosted`
- `NOVA_AI_BASE_URL=http://<private-model-host>:11434/v1`
- `NOVA_AI_MODEL=qwen3:4b`
- `NOVA_AI_ALLOW_PRIVATE_HTTP=true` only when the model host is reachable over a trusted private network.
- `NOVA_AI_PRIVATE_HOST_ALLOWLIST` must contain the exact private hostname, such as `ollama.internal`, when using a private DNS name.
- `NOVA_AI_API_KEY` is optional for a private Ollama instance; use it if your secured model gateway requires a key.

The model host must be reachable from the application server. A localhost address on one machine is not reachable from a different Render service. Use a private network between the two hosts; do not create a public unauthenticated model endpoint.

## Important limits

- This runs an existing open-weight model; it does not copy ChatGPT's model weights or training data into NOVA.
- NOVA's memory and curated research are separate from model training. Saved knowledge can improve later answers without modifying model weights.
- GPU hosting may cost money. Do not enable a paid instance or billing without reviewing the cost and obtaining approval.
- The current Render production service is not changed by this guide. The NOVA provider remains unconfigured until a separate deployment is approved.
