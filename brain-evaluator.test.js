import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAnswerQuality } from "./brain-evaluator.js";

test("accepts a non-empty general answer without inventing research requirements", () => {
  const result = evaluateAnswerQuality({ answer: "A clear answer." });
  assert.equal(result.status, "checks_passed");
  assert.equal(result.failed, 0);
});

test("flags research answers that have no valid source URLs", () => {
  const result = evaluateAnswerQuality({ plan: { route: "research", needsWebResearch: true }, answer: "Here is the answer." });
  assert.equal(result.status, "needs_review");
  assert.equal(result.checks.find(item => item.id === "research_sources_present").passed, false);
});

test("accepts valid HTTP(S) source metadata but rejects credentials and unsafe protocols", () => {
  const result = evaluateAnswerQuality({
    plan: { route: "research" },
    answer: "Sources are listed.",
    sources: ["https://example.com/article", "javascript:alert(1)", "https://user:pass@example.org"]
  });
  assert.equal(result.checks.find(item => item.id === "research_sources_present").detail, "1 valid HTTP(S) source(s) supplied.");
});

test("detects a mismatch between a calculation result and expected result", () => {
  const result = evaluateAnswerQuality({ answer: "The answer is 9.", calculatorResult: { value: 8 }, expectedCalculation: 9 });
  assert.equal(result.status, "needs_review");
  assert.equal(result.checks.find(item => item.id === "calculation_consistent").passed, false);
});

test("requires tool failures to be disclosed in the answer", () => {
  const result = evaluateAnswerQuality({ answer: "Here is the answer.", toolErrors: ["Search timed out"] });
  assert.equal(result.checks.find(item => item.id === "tool_errors_disclosed").passed, false);
});

test("reports test metadata without claiming tests ran when absent", () => {
  const result = evaluateAnswerQuality({ answer: "Done.", tests: { total: 12, failed: 0 } });
  assert.equal(result.checks.find(item => item.id === "test_results_valid").passed, true);
  assert.equal(evaluateAnswerQuality({ answer: "Done." }).checks.some(item => item.id === "test_results_valid"), false);
});
