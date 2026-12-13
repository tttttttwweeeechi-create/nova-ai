import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("KingA/S clone mounts NOVA behind the signed-in account and a separate database", async () => {
  const source = await readFile(new URL("./server.js", import.meta.url), "utf8");
  assert.match(source, /import\s+\{\s*createNovaRouter\s*\}\s+from\s+["']\.\/nova-routes\.js["']/);
  assert.match(source, /import\s+\{\s*assertSeparateNovaDatabase\s*\}\s+from\s+["']\.\/nova-db-safety\.js["']/);
  assert.match(source, /assertSeparateNovaDatabase\(\)/);
  assert.match(source, /const novaPool = process\.env\.NOVA_DATABASE_URL \?/);
  assert.match(source, /NOVA_CHAT_ENABLED === ["\']true["\']/);
  assert.match(source, /import\s+\{\s*getNovaProviderConfig,\s*requestNovaCompletion\s*\}\s+from\s+["\']\.\/nova-provider\.js["\']/);\n  assert.match(source, /completeWithNovaProvider:\s*process\.env\.NOVA_CHAT_ENABLED === ["\']true["\'] && getNovaProviderConfig\(\) \? completeNovaWithIndependentProvider : null/);\n  assert.doesNotMatch(source, /completeNovaWithKingAsProvider|completeWithKingAsProvider/);
  assert.match(source, /app\.get\(["']\/nova["'],\s*requireAuth,\s*noGuests/);
});

test("standalone NOVA server does not import KingA/S server internals", async () => {
  const source = await readFile(new URL("./nova-server.js", import.meta.url), "utf8");
  assert.match(source, /createNovaRouter/);
  assert.doesNotMatch(source, /from\s+["']\.\/server\.js["']/);
  assert.match(source, /NOVA_DATABASE_URL/);
});
