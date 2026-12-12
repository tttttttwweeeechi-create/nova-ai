import test from "node:test";
import assert from "node:assert/strict";
import { createBrainPlan, buildOrchestrationInstructions, evaluateArithmetic, extractCalculation } from "./brain-orchestrator.js";

test("calculator respects arithmetic precedence and parentheses", () => {
  assert.equal(evaluateArithmetic("3 + 4 * 2"), 11);
  assert.equal(evaluateArithmetic("(3 + 4) * 2"), 14);
  assert.equal(evaluateArithmetic("2^3^2"), 512);
});

test("calculator handles decimals and unary signs", () => {
  assert.equal(evaluateArithmetic("-2 + 5.5"), 3.5);
  assert.equal(evaluateArithmetic("10 / 4"), 2.5);
});

test("calculator rejects malformed expressions and unsafe execution payloads", () => {
  assert.equal(evaluateArithmetic("2 + process.exit()"), null);
  assert.equal(evaluateArithmetic("1 / 0"), null);
  assert.equal(evaluateArithmetic("2 + (3 * 4"), null);
  assert.equal(evaluateArithmetic("999999999999999999999999 * 999999999999999999999999"), null);
});

test("extracts explicit calculations without interpreting ordinary prose", () => {
  assert.deepEqual(extractCalculation("What is 12 * (4 + 1)?"), { expression: "12 * (4 + 1)", value: 60 });
  assert.deepEqual(extractCalculation("3 + 4"), { expression: "3 + 4", value: 7 });
  assert.equal(extractCalculation("I have 3 apples and 4 oranges"), null);
});

test("creates bounded plans for research, images, and calculations", () => {
  const plan = createBrainPlan({ message: "Calculate 2 + 2", hasImages: true, needsWebResearch: true });
  assert.equal(plan.route, "research");
  assert.deepEqual(plan.tools, ["web_research", "safe_calculator", "image_understanding"]);
  assert.equal(plan.calculation.value, 4);
  assert.equal(plan.contextBudgetChars, 14000);
  assert.match(buildOrchestrationInstructions(plan), /Quality gate/);
  assert.match(buildOrchestrationInstructions(plan), /sources conflict/);
});
