// Process-local emergency latch. It is intentionally one-way: NOVA cannot
// clear it. Set NOVA_KILL_SWITCH=true in the host environment for a persistent
// stop that survives process restarts; clearing that setting is an operator action.
export function createNovaKillSwitch({ initiallyStopped = false } = {}) {
  let stopped = initiallyStopped === true;
  let reason = stopped ? "environment" : null;
  const controller = new AbortController();
  if (stopped || process.env.NOVA_KILL_SWITCH === "true") {
    stopped = true;
    controller.abort(new Error("NOVA emergency stop activated."));
  }
  return Object.freeze({
    stop(nextReason = "owner_requested") {
      stopped = true;
      reason = String(nextReason || "owner_requested").slice(0, 80);
      if (!controller.signal.aborted) controller.abort(new Error("NOVA emergency stop activated."));
      return true;
    },
    isStopped() {
      return stopped || process.env.NOVA_KILL_SWITCH === "true";
    },
    getReason() {
      return reason || (process.env.NOVA_KILL_SWITCH === "true" ? "environment" : null);
    },
    getSignal() {
      return controller.signal;
    }
  });
}
