import { createNovaMemoryEntry } from "./nova-core.js";

const MAX_ENTRIES_PER_ACCOUNT = 200;

export async function ensureNovaMemorySchema(pool) {
  if (!pool?.query) throw new Error("Persistent NOVA memory is not connected.");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS nova_memory_entries (
      user_email TEXT NOT NULL,
      memory_id TEXT NOT NULL,
      category VARCHAR(40) NOT NULL,
      content VARCHAR(4000) NOT NULL,
      source VARCHAR(300) NOT NULL DEFAULT 'conversation',
      confidence REAL NOT NULL DEFAULT 0.5,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_email, memory_id)
    );
    CREATE INDEX IF NOT EXISTS nova_memory_user_updated_idx
      ON nova_memory_entries (user_email, updated_at DESC);
  `);
}

export async function listNovaMemories(pool, userEmail, limit = 30) {
  const email = String(userEmail || "").trim().toLowerCase();
  if (!email) throw new TypeError("A signed-in account is required.");
  await ensureNovaMemorySchema(pool);
  const safeLimit = Math.max(1, Math.min(50, Number.isInteger(limit) ? limit : 30));
  const result = await pool.query(
    `SELECT memory_id AS id, category, content, source, confidence,
            created_at AS "createdAt"
       FROM nova_memory_entries
      WHERE user_email = $1
      ORDER BY updated_at DESC
      LIMIT $2`,
    [email, safeLimit]
  );
  return result.rows;
}

export async function saveNovaMemory(pool, userEmail, input) {
  const email = String(userEmail || "").trim().toLowerCase();
  if (!email) throw new TypeError("A signed-in account is required.");
  const entry = createNovaMemoryEntry(input);
  if (!entry) throw new TypeError("Enter a memory category and content.");
  await ensureNovaMemorySchema(pool);

  const existing = await pool.query(
    "SELECT 1 FROM nova_memory_entries WHERE user_email=$1 AND memory_id=$2",
    [email, entry.id]
  );
  if (!existing.rowCount) {
    const count = await pool.query(
      "SELECT COUNT(*)::int AS total FROM nova_memory_entries WHERE user_email=$1",
      [email]
    );
    if (Number(count.rows?.[0]?.total || 0) >= MAX_ENTRIES_PER_ACCOUNT) {
      throw new RangeError("NOVA memory is full. Review existing entries before adding more.");
    }
  }

  await pool.query(
    `INSERT INTO nova_memory_entries
       (user_email, memory_id, category, content, source, confidence, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
     ON CONFLICT (user_email, memory_id) DO UPDATE SET
       category=EXCLUDED.category,
       content=EXCLUDED.content,
       source=EXCLUDED.source,
       confidence=EXCLUDED.confidence,
       updated_at=NOW()`,
    [email, entry.id, entry.category, entry.content, entry.source, entry.confidence, entry.createdAt]
  );
  return entry;
}

export async function deleteNovaMemory(pool, userEmail, memoryId) {
  const email = String(userEmail || "").trim().toLowerCase();
  const id = String(memoryId || "").trim().slice(0, 100);
  if (!email || !id) throw new TypeError("A signed-in account and memory ID are required.");
  await ensureNovaMemorySchema(pool);
  const result = await pool.query(
    "DELETE FROM nova_memory_entries WHERE user_email=$1 AND memory_id=$2",
    [email, id]
  );
  return result.rowCount > 0;
}
