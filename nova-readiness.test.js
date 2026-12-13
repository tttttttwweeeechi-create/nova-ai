import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createNovaRouter } from "./nova-routes.js";

async function withServer(router, run) {
  const app = express();
  app.use(express.json());
  app.use("/api/nova", router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const address = server.address();
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test("owner readiness status reports independent model and storage configuration without secrets", async () => {
  const previousContainment = process.env.NOVA_CONTAINMENT_ENABLED;
  const previousBackground = process.env.NOVA_BACKGROUND_RESEARCH_ENABLED;
  process.env.NOVA_CONTAINMENT_ENABLED = "true";
  process.env.NOVA_BACKGROUND_RESEARCH_ENABLED = "true";
  try {
    const router = createNovaRouter({
      requireAuth: (req, _res, next) => { req.user = { email: "owner@example.com" }; next(); },
      requireOwner: (_req, _res, next) => next(),
      noGuests: (_req, _res, next) => next(),
      pool: { query: async () => ({ rows: [] }) },
      modelProviderConfigured: true,
      modelChatEnabled: false,
      killSwitch: { isStopped: () => false, getReason: () => null }
    });
    await withServer(router, async base => {
      const response = await fetch(base + "/api/nova/control/status");
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.modelProviderConfigured, true);
      assert.equal(body.modelChatEnabled, false);
      assert.equal(body.dedicatedDatabaseConfigured, true);
      assert.equal(body.backgroundResearchEnabled, true);
      assert.equal(JSON.stringify(body).includes("secret"), false);
    });
  } finally {
    if (previousContainment === undefined) delete process.env.NOVA_CONTAINMENT_ENABLED;
    else process.env.NOVA_CONTAINMENT_ENABLED = previousContainment;
    if (previousBackground === undefined) delete process.env.NOVA_BACKGROUND_RESEARCH_ENABLED;
    else process.env.NOVA_BACKGROUND_RESEARCH_ENABLED = previousBackground;
  }
});

test("readiness status does not mistake missing model or database settings for ready", async () => {
  const previousContainment = process.env.NOVA_CONTAINMENT_ENABLED;
  const previousBackground = process.env.NOVA_BACKGROUND_RESEARCH_ENABLED;
  process.env.NOVA_CONTAINMENT_ENABLED = "true";
  process.env.NOVA_BACKGROUND_RESEARCH_ENABLED = "true";
  try {
    const router = createNovaRouter({
      requireAuth: (req, _res, next) => { req.user = { email: "owner@example.com" }; next(); },
      requireOwner: (_req, _res, next) => next(),
      noGuests: (_req, _res, next) => next(),
      pool: null,
      modelProviderConfigured: false,
      modelChatEnabled: false,
      killSwitch: { isStopped: () => false, getReason: () => null }
    });
    await withServer(router, async base => {
      const response = await fetch(base + "/api/nova/control/status");
      const body = await response.json();
      assert.equal(body.modelProviderConfigured, false);
      assert.equal(body.modelChatEnabled, false);
      assert.equal(body.dedicatedDatabaseConfigured, false);
      assert.equal(body.backgroundResearchEnabled, false);
    });
  } finally {
    if (previousContainment === undefined) delete process.env.NOVA_CONTAINMENT_ENABLED;
    else process.env.NOVA_CONTAINMENT_ENABLED = previousContainment;
    if (previousBackground === undefined) delete process.env.NOVA_BACKGROUND_RESEARCH_ENABLED;
    else process.env.NOVA_BACKGROUND_RESEARCH_ENABLED = previousBackground;
  }
});
