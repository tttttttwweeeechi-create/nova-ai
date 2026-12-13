import test from "node:test";
import assert from "node:assert/strict";
import { assertSeparateNovaDatabase } from "./nova-db-safety.js";

test("NOVA rejects a KingA/S database even when credentials or query options differ", () => {
  assert.throws(() => assertSeparateNovaDatabase({
    DATABASE_URL: "postgres://kingas:one@db.example:5432/kingas?sslmode=require",
    NOVA_DATABASE_URL: "postgres://nova:two@db.example:5432/kingas?sslmode=disable"
  }), /separate database/);
});

test("NOVA accepts a different database on the same PostgreSQL host", () => {
  assert.equal(assertSeparateNovaDatabase({
    DATABASE_URL: "postgres://kingas:one@db.example:5432/kingas",
    NOVA_DATABASE_URL: "postgres://nova:two@db.example:5432/nova"
  }), true);
});

test("database guard permits a standalone NOVA host without KingA/S credentials", () => {
  assert.equal(assertSeparateNovaDatabase({ NOVA_DATABASE_URL: "postgres://nova:pw@db.example/nova" }), true);
});
