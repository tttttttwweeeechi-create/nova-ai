// A hard policy boundary for NOVA's optional autonomous tools.
// The model never supplies or edits this policy. Unknown actions are denied.
export const NOVA_CONTAINMENT_LIMITS = Object.freeze({
  maxConcurrentTasks: 1,
  maxTasksPerHour: 5,
  maxTaskRuntimeMs: 5 * 60 * 1000,
  maxMemoryEntries: 200,
  maxResearchPagesPerTask: 8,
  maxBytesPerPage: 1_000_000,
  maxTotalResearchBytes: 4_000_000,
  maxToolCallsPerTask: 20,
  maxOutputCharacters: 20_000
});

const SAFE_AUTONOMOUS_ACTIONS = new Set([
  "web_research", "read_approved_diagnostics", "prepare_patch", "run_isolated_tests"
]);
const NEVER_AUTONOMOUS_ACTIONS = new Set([
  "modify_production", "deploy_production", "change_secrets", "delete_persistent_data",
  "access_private_user_files", "control_user_device", "change_security_policy",
  "create_credentials", "provision_paid_resources", "access_host_filesystem",
  "execute_host_command", "open_network_listener", "modify_firewall"
]);
const safeText = value => String(value || "").replace(/[\r\n\t]/g, " ").slice(0, 300);

export function evaluateNovaAction(action, context = {}) {
  if (typeof action !== "string" || !action.trim()) return Object.freeze({ allowed: false, reason: "invalid_action" });
  const normalized = action.trim().toLowerCase();
  if (NEVER_AUTONOMOUS_ACTIONS.has(normalized)) return Object.freeze({ allowed: false, reason: "permanently_blocked" });
  if (!SAFE_AUTONOMOUS_ACTIONS.has(normalized)) return Object.freeze({ allowed: false, reason: "not_allowlisted" });
  if (context.killSwitch === true) return Object.freeze({ allowed: false, reason: "kill_switch_active" });
  if (context.containmentEnabled !== true) return Object.freeze({ allowed: false, reason: "containment_not_enabled" });
  if (normalized === "run_isolated_tests" && context.isolatedSandbox !== true) return Object.freeze({ allowed: false, reason: "isolated_sandbox_required" });
  if (normalized === "read_approved_diagnostics" && context.diagnosticsApproved !== true) return Object.freeze({ allowed: false, reason: "diagnostics_not_approved" });
  return Object.freeze({ allowed: true, reason: "allowlisted_low_impact_action" });
}

export function createNovaAuditEvent({ action, decision, reason, taskId = "" } = {}) {
  return Object.freeze({
    timestamp: new Date().toISOString(),
    action: safeText(action),
    decision: decision === "allow" ? "allow" : "deny",
    reason: safeText(reason),
    taskId: safeText(taskId)
  });
}

export function getNovaRuntimeLimits(env = process.env) {
  const bounded = (name, fallback, ceiling) => {
    const value = Number(env[name]);
    return Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), ceiling) : fallback;
  };
  return Object.freeze({
    maxConcurrentTasks: bounded("NOVA_MAX_CONCURRENT_TASKS", 1, 1),
    maxTasksPerHour: bounded("NOVA_MAX_TASKS_PER_HOUR", 5, 5),
    maxTaskRuntimeMs: bounded("NOVA_MAX_TASK_RUNTIME_MS", 300000, 300000),
    maxToolCallsPerTask: bounded("NOVA_MAX_TOOL_CALLS_PER_TASK", 20, 20),
    maxResearchPagesPerTask: bounded("NOVA_MAX_RESEARCH_PAGES_PER_TASK", 8, 8),
    maxOutputCharacters: bounded("NOVA_MAX_OUTPUT_CHARACTERS", 20000, 20000)
  });
}
