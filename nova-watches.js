import { randomUUID } from "node:crypto";

const MIN_INTERVAL_HOURS = 6;
const MAX_INTERVAL_HOURS = 168;
const MAX_WATCHES_PER_ACCOUNT = 10;

const clean = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";

export async function ensureNovaResearchWatchSchema(pool) {
  if (!pool?.query) throw new Error("Persistent NOVA research scheduling is not connected.");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS nova_research_watches (
      user_email TEXT NOT NULL,
      watch_id UUID NOT NULL,
      query VARCHAR(1200) NOT NULL,
      interval_hours INTEGER NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      next_run_at TIMESTAMPTZ NOT NULL,
      last_run_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_email, watch_id),
      CHECK (interval_hours BETWEEN 6 AND 168)
    );
    CREATE INDEX IF NOT EXISTS nova_research_watches_due_idx
      ON nova_research_watches (enabled, next_run_at);
  `);
}

export async function createNovaResearchWatch(pool, userEmail, input = {}) {
  const email = clean(userEmail, 320).toLowerCase();
  const query = clean(input.query, 1200);
  const intervalHours = Number(input.intervalHours);
  if (!email || !query) throw new TypeError("A signed-in account and research topic are required.");
  if (!Number.isInteger(intervalHours) || intervalHours < MIN_INTERVAL_HOURS || intervalHours > MAX_INTERVAL_HOURS) {
    throw new RangeError("Research watch intervals must be between 6 hours and 7 days.");
  }
  await ensureNovaResearchWatchSchema(pool);
  const count = await pool.query(
    "SELECT COUNT(*)::int AS total FROM nova_research_watches WHERE user_email=$1 AND enabled=true",
    [email]
  );
  if (Number(count.rows?.[0]?.total || 0) >= MAX_WATCHES_PER_ACCOUNT) {
    throw new RangeError("NOVA can keep at most 10 active research watches per account.");
  }
  const id = randomUUID();
  const result = await pool.query(
    `INSERT INTO nova_research_watches
       (user_email, watch_id, query, interval_hours, next_run_at)
     VALUES ($1, $2, $3, $4, NOW() + ($4 * INTERVAL '1 hour'))
     RETURNING watch_id AS id, query, interval_hours AS "intervalHours",
               enabled, next_run_at AS "nextRunAt", last_run_at AS "lastRunAt",
               created_at AS "createdAt"`,
    [email, id, query, intervalHours]
  );
  return result.rows?.[0] || { id, query, intervalHours, enabled: true };
}

export async function listNovaResearchWatches(pool, userEmail) {
  const email = clean(userEmail, 320).toLowerCase();
  if (!email) throw new TypeError("A signed-in account is required.");
  await ensureNovaResearchWatchSchema(pool);
  const result = await pool.query(
    `SELECT watch_id AS id, query, interval_hours AS "intervalHours",
            enabled, next_run_at AS "nextRunAt", last_run_at AS "lastRunAt",
            created_at AS "createdAt"
       FROM nova_research_watches
      WHERE user_email=$1
      ORDER BY created_at DESC
      LIMIT 10`,
    [email]
  );
  return result.rows;
}

export async function deleteNovaResearchWatch(pool, userEmail, watchId) {
  const email = clean(userEmail, 320).toLowerCase();
  const id = clean(watchId, 80);
  if (!email || !/^[0-9a-f-]{36}$/i.test(id)) throw new TypeError("A signed-in account and valid watch ID are required.");
  await ensureNovaResearchWatchSchema(pool);
  const result = await pool.query(
    "DELETE FROM nova_research_watches WHERE user_email=$1 AND watch_id=$2",
    [email, id]
  );
  return result.rowCount > 0;
}

export async function claimDueNovaResearchWatch(pool) {
  await ensureNovaResearchWatchSchema(pool);
  const result = await pool.query(`
    UPDATE nova_research_watches
       SET last_run_at = NOW(),
           next_run_at = NOW() + (interval_hours * INTERVAL '1 hour')
     WHERE (user_email, watch_id) = (
       SELECT user_email, watch_id
         FROM nova_research_watches
        WHERE enabled = TRUE AND next_run_at <= NOW()
        ORDER BY next_run_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
     )
     RETURNING user_email AS "userEmail", watch_id AS id, query,
               interval_hours AS "intervalHours"
  `);
  return result.rows?.[0] || null;
}
