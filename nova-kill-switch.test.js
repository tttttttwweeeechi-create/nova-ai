import test from "node:test";
import assert from "node:assert/strict";
import { createNovaKillSwitch } from "./nova-kill-switch.js";

test("emergency stop is one-way and cannot be cleared by NOVA", () => {
  const control = createNovaKillSwitch();
  assert.equal(control.isStopped(), false);
  const signal = control.getSignal();
  assert.equal(signal.aborted, false);
  assert.equal(control.stop("owner_requested"), true);
  assert.equal(control.isStopped(), true);
  assert.equal(signal.aborted, true);
  assert.equal(typeof control.start, "undefined");
});

test("environment kill switch starts stopped", () => {
  const control = createNovaKillSwitch({ initiallyStopped: true });
  assert.equal(control.isStopped(), true);
  assert.equal(control.getSignal().aborted, true);
});
