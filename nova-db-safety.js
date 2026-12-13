function databaseIdentity(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    if (!["postgres:", "postgresql:"].includes(url.protocol)) return value;
    const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    return url.hostname.toLowerCase() + ":" + (url.port || "5432") + "/" + database;
  } catch {
    return value;
  }
}

export function assertSeparateNovaDatabase(env = process.env) {
  const nova = databaseIdentity(env.NOVA_DATABASE_URL);
  const kingas = databaseIdentity(env.DATABASE_URL);
  if (nova && kingas && nova === kingas) {
    throw new Error("NOVA_DATABASE_URL must identify a separate database, not KingA/S DATABASE_URL.");
  }
  return true;
}
