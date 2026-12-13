import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test("standalone NOVA gateway starts separately and protects its API with its own token", async t => {
  const port = await unusedPort();
  const token = "nova-test-token-" + "x".repeat(48);
  const child = spawn(process.execPath, ["nova-server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NOVA_ACCESS_TOKEN: token,
      NOVA_OWNER_EMAIL: "test@nova.local",
      NOVA_DATABASE_URL: "",
      NOVA_AI_BASE_URL: "",
      NOVA_AI_MODEL: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk.toString(); });
  child.stderr.on("data", chunk => { output += chunk.toString(); });
  t.after(() => { if (!child.killed) child.kill("SIGTERM"); });

  const base = "http://127.0.0.1:" + port;
  let health;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (child.exitCode !== null) throw new Error("NOVA gateway exited early: " + output);
    try {
      health = await fetch(base + "/health", { signal: AbortSignal.timeout(500) });
      break;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  assert.ok(health, "NOVA gateway did not become ready: " + output);
  assert.equal(health.status, 200);
  const status = await health.json();
  assert.equal(status.service, "NOVA");
  assert.equal(status.separatedFromKingAS, true);
  assert.equal(status.memoryConfigured, false);

  const denied = await fetch(base + "/api/nova/memory");
  assert.equal(denied.status, 401);

  const accepted = await fetch(base + "/api/nova/memory", {
    headers: { Authorization: "Bearer " + token }
  });
  assert.equal(accepted.status, 503); // Correct token; memory is intentionally unconfigured in this smoke test.
  const body = await accepted.json();
  assert.match(body.error, /memory is not connected/i);
});
