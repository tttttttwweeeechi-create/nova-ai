import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAdminEmail,
  isValidAdminEmail,
  isOwnerAdmin,
  canManageAdminList,
  canRemoveAdmin,
  isAdminAccount
} from "./admin-access.js";

test("normalizes admin emails consistently", () => {
  assert.equal(normalizeAdminEmail("  OWNER@Example.COM "), "owner@example.com");
});

test("accepts valid email addresses and rejects malformed values", () => {
  assert.equal(isValidAdminEmail("admin@example.com"), true);
  assert.equal(isValidAdminEmail("not-an-email"), false);
  assert.equal(isValidAdminEmail("x@"), false);
  assert.equal(isValidAdminEmail("x@y.com".padEnd(256, "a")), false);
});

test("only the configured owner with owner role can manage administrators", () => {
  const owner = { email: "OWNER@example.com", adminRole: "owner" };
  assert.equal(isOwnerAdmin(owner, "owner@example.com"), true);
  assert.equal(canManageAdminList(owner, "owner@example.com"), true);
  assert.equal(canManageAdminList({ email: owner.email, adminRole: "admin" }, "owner@example.com"), false);
  assert.equal(canManageAdminList({ email: "other@example.com", adminRole: "owner" }, "owner@example.com"), false);
});

test("an administrator cannot remove the configured owner", () => {
  assert.equal(canRemoveAdmin("owner@example.com", "OWNER@example.com"), false);
  assert.equal(canRemoveAdmin("other@example.com", "owner@example.com"), true);
  assert.equal(canRemoveAdmin("", "owner@example.com"), false);
});

test("both owner and admin roles are recognized as admin accounts", () => {
  assert.equal(isAdminAccount("owner"), true);
  assert.equal(isAdminAccount("admin"), true);
  assert.equal(isAdminAccount("user"), false);
  assert.equal(isAdminAccount("guest"), false);
});
