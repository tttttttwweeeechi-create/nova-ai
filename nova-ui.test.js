import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("NOVA browser script parses and includes bounded research and explicit handoff controls", async () => {
  const html = await readFile(new URL("./nova-public/nova.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  new vm.Script(scripts[0][1]);
  assert.match(html, /id="researchForm"/);
  assert.match(html, /id="handoff"/);
  assert.match(html, /Delete this saved memory/);
  assert.match(html, /pendingResearchContext/);
  assert.match(html, /credentials:"same-origin"/);
  assert.match(html, /Please sign in to KingA\/S first/);
  assert.doesNotMatch(html, /nova_access_token|accessToken|accessForm/);
  assert.match(html, /textContent=/);
});
