import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("NOVA browser script parses and includes bounded research and explicit handoff controls", async () => {
  const html = await readFile(new URL("./nova-public/nova.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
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


test("KingA/S inline browser scripts parse", async () => {
  const html = await readFile(new URL("./public/index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(script => script.trim());
  assert.ok(scripts.length > 0, "KingA/S should contain inline browser scripts");
  scripts.forEach((script, index) => {
    try {
      new vm.Script(script, { filename: `public/index.html inline script #${index + 1}` });
    } catch (error) {
      assert.fail(`KingA/S inline script #${index + 1} failed to parse: ${error.stack || error.message}`);
    }
  });
});
