import test from "node:test";
import assert from "node:assert/strict";
import { deleteNovaMemory, listNovaMemories, saveNovaMemory } from "./nova-memory.js";

function createFakePool() {
  const rows = new Map();
  return {
    rows,
    async query(sql, values = []) {
      if (sql.includes("CREATE TABLE")) return { rows: [], rowCount: 0 };
      if (sql.includes("SELECT 1 FROM nova_memory_entries")) {
        return { rows: rows.has(values[0] + ":" + values[1]) ? [{}] : [], rowCount: rows.has(values[0] + ":" + values[1]) ? 1 : 0 };
      }
      if (sql.includes("COUNT(*)")) {
        return { rows: [{ total: [...rows.keys()].filter(key => key.startsWith(values[0] + ":")).length }] };
      }
      if (sql.includes("INSERT INTO nova_memory_entries")) {
        rows.set(values[0] + ":" + values[1], {
          id: values[1], category: values[2], content: values[3],
          source: values[4], confidence: values[5], createdAt: values[6]
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("DELETE FROM nova_memory_entries")) {
        return { rows: [], rowCount: rows.delete(values[0] + ":" + values[1]) ? 1 : 0 };
      }
      if (sql.includes("SELECT memory_id AS id")) {
        return { rows: [...rows.entries()]
          .filter(([key]) => key.startsWith(values[0] + ":"))
          .map(([, value]) => value).slice(0, values[1]) };
      }
      throw new Error("Unexpected SQL in test: " + sql);
    }
  };
}

test("NOVA memory is isolated by signed-in account", async () => {
  const pool = createFakePool();
  await saveNovaMemory(pool, "A@example.com", {
    id: "a1", category: "preference", content: "Explain changes clearly."
  });
  await saveNovaMemory(pool, "B@example.com", {
    id: "b1", category: "note", content: "Separate account memory."
  });
  const a = await listNovaMemories(pool, "a@example.com");
  const b = await listNovaMemories(pool, "b@example.com");
  assert.equal(a.length, 1);
  assert.equal(a[0].content, "Explain changes clearly.");
  assert.equal(b.length, 1);
  assert.equal(b[0].content, "Separate account memory.");
});

test("NOVA rejects empty memory and caps entries per account", async () => {
  const pool = createFakePool();
  await assert.rejects(saveNovaMemory(pool, "a@example.com", {}), /category and content/);
  for (let i = 0; i < 200; i++) {
    await saveNovaMemory(pool, "a@example.com", {
      id: "entry-" + i, category: "note", content: "Memory " + i
    });
  }
  await assert.rejects(saveNovaMemory(pool, "a@example.com", {
    id: "entry-201", category: "note", content: "One too many"
  }), /memory is full/);
});

test("memory deletion is restricted to the requesting account", async () => {
  const pool = createFakePool();
  await saveNovaMemory(pool, "owner@example.com", {
    id: "private-note", category: "project", content: "Private NOVA note."
  });
  assert.equal(await deleteNovaMemory(pool, "other@example.com", "private-note"), false);
  assert.equal((await listNovaMemories(pool, "owner@example.com")).length, 1);
  assert.equal(await deleteNovaMemory(pool, "owner@example.com", "private-note"), true);
  assert.equal((await listNovaMemories(pool, "owner@example.com")).length, 0);
});
