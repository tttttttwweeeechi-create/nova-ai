import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("KingA/S entry point no longer mounts NOVA routes", async () => {
  const source = await readFile(new URL("./server.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /createNovaRouter/);
  assert.doesNotMatch(source, /\/api\/nova/);
});

test("standalone NOVA server does not import KingA/S server internals", async () => {
  const source = await readFile(new URL("./nova-server.js", import.meta.url), "utf8");
  assert.match(source, /createNovaRouter/);
  assert.doesNotMatch(source, /from\s+["']\.\/server\.js["']/);
  assert.match(source, /NOVA_DATABASE_URL/);
});
