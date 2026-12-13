import test from "node:test";
import assert from "node:assert/strict";
import {
  createNovaResearchWatch,
  listNovaResearchWatches,
  deleteNovaResearchWatch,
  claimDueNovaResearchWatch
} from "./nova-watches.js";

function createPool() {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 0 }] };
      if (sql.includes("RETURNING watch_id AS id")) return { rows: [{
        id: params[1], query: params[2], intervalHours: params[3], enabled: true
      }] };
      if (sql.includes("SELECT watch_id AS id")) return { rows: [{ id: "00000000-0000-4000-8000-000000000001", query: "AI model updates" }] };
      if (sql.includes("RETURNING user_email AS")) return { rows: [{ userEmail: "owner@example.com", id: "watch-1", query: "AI model updates" }] };
      if (sql.startsWith("DELETE FROM nova_research_watches")) return { rowCount: 1, rows: [] };
      return { rowCount: 1, rows: [] };
    }
  };
}

test("research watches are account-scoped and require a bounded interval", async () => {
  const pool = createPool();
  const watch = await createNovaResearchWatch(pool, "Owner@Example.com", {
    query: "  AI model updates  ", intervalHours: 24
  });
  assert.equal(watch.query, "AI model updates");
  assert.equal(watch.intervalHours, 24);
  const insert = pool.calls.find(call => call.sql.includes("INSERT INTO nova_research_watches"));
  assert.equal(insert.params[0], "owner@example.com");
  assert.equal(insert.params[2], "AI model updates");
  await assert.rejects(createNovaResearchWatch(pool, "owner@example.com", {
    query: "too frequent", intervalHours: 1
  }), /between 6 hours and 7 days/);
});

test("research watches can be listed and deleted only within the signed-in account", async () => {
  const pool = createPool();
  const watches = await listNovaResearchWatches(pool, "OWNER@example.com");
  assert.equal(watches.length, 1);
  const select = pool.calls.find(call => call.sql.includes("SELECT watch_id AS id"));
  assert.equal(select.params[0], "owner@example.com");
  assert.equal(await deleteNovaResearchWatch(pool, "OWNER@example.com", "00000000-0000-4000-8000-000000000001"), true);
  const remove = pool.calls.find(call => call.sql.startsWith("DELETE FROM nova_research_watches"));
  assert.equal(remove.params[0], "owner@example.com");
});

test("due research watches are claimed atomically with skip-locked semantics", async () => {
  const pool = createPool();
  const watch = await claimDueNovaResearchWatch(pool);
  assert.equal(watch.query, "AI model updates");
  const claim = pool.calls.find(call => call.sql.includes("FOR UPDATE SKIP LOCKED"));
  assert.ok(claim);
});

test("research watch count is capped per account", async () => {
  const pool = createPool();
  pool.query = async (sql, params = []) => {
    pool.calls.push({ sql, params });
    if (sql.includes("COUNT(*)::int AS total")) return { rows: [{ total: 10 }] };
    return { rowCount: 1, rows: [] };
  };
  await assert.rejects(createNovaResearchWatch(pool, "owner@example.com", {
    query: "another topic", intervalHours: 24
  }), /at most 10 active research watches/);
});
