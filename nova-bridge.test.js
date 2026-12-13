import test from "node:test";
import assert from "node:assert/strict";
import { createNovaHandoffPacket, getNovaKingAsHealthConfig, readKingAsHealth } from "./nova-bridge.js";

test("KingA/S bridge accepts only an exact HTTPS health URL and hostname allowlist", () => {
  const env = {
    NOVA_KINGAS_HEALTH_URL: "https://kingas.example/health",
    NOVA_KINGAS_HEALTH_HOST: "kingas.example"
  };
  assert.equal(getNovaKingAsHealthConfig(env).host, "kingas.example");
  assert.equal(getNovaKingAsHealthConfig({ ...env, NOVA_KINGAS_HEALTH_URL: "http://kingas.example/health" }), null);
  assert.equal(getNovaKingAsHealthConfig({ ...env, NOVA_KINGAS_HEALTH_URL: "https://kingas.example/api/admin/diagnostics" }), null);
  assert.equal(getNovaKingAsHealthConfig({ ...env, NOVA_KINGAS_HEALTH_URL: "https://evil.example/health" }), null);
  assert.equal(getNovaKingAsHealthConfig({ ...env, NOVA_KINGAS_HEALTH_URL: "https://user:pass@kingas.example/health" }), null);
  assert.equal(getNovaKingAsHealthConfig({ ...env, NOVA_KINGAS_HEALTH_URL: "https://kingas.example/health?x=1" }), null);
});

test("KingA/S diagnostics default to disabled and reject private DNS answers", async () => {
  assert.deepEqual(await readKingAsHealth({ env: {} }), {
    available: false, reason: "diagnostics_not_configured"
  });
  await assert.rejects(readKingAsHealth({
    env: { NOVA_KINGAS_HEALTH_URL: "https://kingas.example/health", NOVA_KINGAS_HEALTH_HOST: "kingas.example" },
    lookupImpl: async () => [{ address: "127.0.0.1", family: 4 }]
  }), /public IP addresses/);
});

test("read-only health bridge returns only the allowlisted healthy status", async () => {
  const result = await readKingAsHealth({
    env: { NOVA_KINGAS_HEALTH_URL: "https://kingas.example/health", NOVA_KINGAS_HEALTH_HOST: "kingas.example" },
    lookupImpl: async () => [{ address: "93.184.216.34", family: 4 }],
    requestImpl: async () => ({ status: 200, body: JSON.stringify({ status: "ok", secret: "must-not-leak", admin: true }) })
  });
  assert.equal(result.available, true);
  assert.equal(result.status, "ok");
  assert.equal(Object.hasOwn(result, "secret"), false);
  assert.equal(Object.hasOwn(result, "admin"), false);
});

test("handoff packet is bounded, typed, and honestly marked as manual export", () => {
  const packet = createNovaHandoffPacket({ content: "NOVA's independent finding.", target: "chatgpt", taskId: "task/42" });
  assert.equal(packet.protocol, "nova-handoff-v1");
  assert.equal(packet.source, "NOVA");
  assert.equal(packet.target, "chatgpt");
  assert.equal(packet.taskId, "task42");
  assert.equal(packet.delivery, "manual-export");
  assert.match(packet.note, /has not been delivered/);
  assert.throws(() => createNovaHandoffPacket({ content: "" }), /between 1 and 6,000/);
  assert.throws(() => createNovaHandoffPacket({ content: "x", target: "production" }), /supported handoff/);
});

test("KingA/S bridge rejects mixed public and private DNS answers", async () => {
  await assert.rejects(readKingAsHealth({
    env: {
      NOVA_KINGAS_HEALTH_URL: "https://kingas.example/health",
      NOVA_KINGAS_HEALTH_HOST: "kingas.example"
    },
    lookupImpl: async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.8", family: 4 }
    ]
  }), /public IP addresses/);
});

test("KingA/S bridge never follows redirects", async () => {
  await assert.rejects(readKingAsHealth({
    env: {
      NOVA_KINGAS_HEALTH_URL: "https://kingas.example/health",
      NOVA_KINGAS_HEALTH_HOST: "kingas.example"
    },
    lookupImpl: async () => [{ address: "93.184.216.34", family: 4 }],
    requestImpl: async () => ({ status: 302, body: "", headers: { location: "https://other.example/health" } })
  }), /HTTP 302/);
});
