import test from "node:test";
import assert from "node:assert/strict";
import { NOVA_CONTAINMENT_LIMITS, createNovaAuditEvent, evaluateNovaAction, getNovaRuntimeLimits } from "./nova-containment.js";

test("autonomous work is denied until containment is explicitly enabled", () => {
  assert.deepEqual(evaluateNovaAction("web_research"), { allowed: false, reason: "containment_not_enabled" });
});
test("only allowlisted low-impact actions can run", () => {
  assert.equal(evaluateNovaAction("web_research", { containmentEnabled: true }).allowed, true);
  assert.equal(evaluateNovaAction("prepare_patch", { containmentEnabled: true }).allowed, true);
  assert.equal(evaluateNovaAction("run_isolated_tests", { containmentEnabled: true }).reason, "isolated_sandbox_required");
  assert.equal(evaluateNovaAction("run_isolated_tests", { containmentEnabled: true, isolatedSandbox: true }).allowed, true);
});
test("high-impact and host-control actions remain permanently blocked", () => {
  for (const action of ["modify_production","deploy_production","change_secrets","delete_persistent_data","access_private_user_files","control_user_device","change_security_policy","create_credentials","provision_paid_resources","access_host_filesystem","execute_host_command","open_network_listener","modify_firewall"]) {
    assert.equal(evaluateNovaAction(action, { containmentEnabled: true, isolatedSandbox: true, diagnosticsApproved: true }).reason, "permanently_blocked");
  }
});
test("unknown actions and kill switch are denied", () => {
  assert.equal(evaluateNovaAction("install_plugin", { containmentEnabled: true }).reason, "not_allowlisted");
  assert.equal(evaluateNovaAction("web_research", { containmentEnabled: true, killSwitch: true }).reason, "kill_switch_active");
});
test("diagnostics require explicit approval", () => {
  assert.equal(evaluateNovaAction("read_approved_diagnostics", { containmentEnabled: true }).reason, "diagnostics_not_approved");
  assert.equal(evaluateNovaAction("read_approved_diagnostics", { containmentEnabled: true, diagnosticsApproved: true }).allowed, true);
});
test("runtime limits cannot be raised above fixed ceilings", () => {
  const limits = getNovaRuntimeLimits({
    NOVA_MAX_CONCURRENT_TASKS:"500", NOVA_MAX_TASKS_PER_HOUR:"999",
    NOVA_MAX_TASK_RUNTIME_MS:"99999999", NOVA_MAX_TOOL_CALLS_PER_TASK:"999",
    NOVA_MAX_RESEARCH_PAGES_PER_TASK:"999", NOVA_MAX_OUTPUT_CHARACTERS:"999999"
  });
  assert.deepEqual(limits, { maxConcurrentTasks:1, maxTasksPerHour:5, maxTaskRuntimeMs:300000, maxToolCallsPerTask:20, maxResearchPagesPerTask:8, maxOutputCharacters:20000 });
  assert.equal(NOVA_CONTAINMENT_LIMITS.maxConcurrentTasks, 1);
});
test("audit events sanitize and bound fields", () => {
  const event = createNovaAuditEvent({ action:"web_research\nignored", decision:"allow", reason:"approved\nreason", taskId:"task-1" });
  assert.equal(event.action, "web_research ignored");
  assert.equal(event.decision, "allow");
  assert.equal(event.reason, "approved reason");
});
