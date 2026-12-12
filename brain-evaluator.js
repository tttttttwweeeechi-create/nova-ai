// KingA/S Brain v3 — deterministic answer quality checks.
// Checks observable evidence and execution metadata; it does not pretend to judge truth or replace the language model.
const VALID_URL = value => {
  try {
    const url = new URL(String(value || ""));
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch { return false; }
};

export function evaluateAnswerQuality({
  plan = {},
  answer = "",
  sources = [],
  toolErrors = [],
  calculatorResult = null,
  expectedCalculation = null,
  tests = null
} = {}) {
  const text = String(answer || "").trim();
  const route = String(plan.route || "general");
  const checks = [];
  const add = (id, passed, detail) => checks.push({ id, passed: Boolean(passed), detail });

  add("answer_present", text.length > 0, text ? "A response was produced." : "The response is empty.");
  const validSources = Array.isArray(sources) ? sources.filter(source => VALID_URL(source?.url || source)) : [];
  if (route === "research" || plan.needsWebResearch) {
    add("research_sources_present", validSources.length > 0,
      validSources.length ? validSources.length + " valid HTTP(S) source(s) supplied." : "No valid source URLs were supplied.");
  }
  if (calculatorResult && Number.isFinite(Number(calculatorResult.value))) {
    const expected = expectedCalculation ?? calculatorResult.value;
    add("calculation_consistent", Number(calculatorResult.value) === Number(expected),
      Number(calculatorResult.value) === Number(expected) ? "Reported calculation matches the deterministic result." : "Reported calculation differs from the deterministic result.");
  }
  add("tool_errors_disclosed", !Array.isArray(toolErrors) || toolErrors.length === 0 || /fail|unavailable|error|could not|unable/i.test(text),
    !Array.isArray(toolErrors) || toolErrors.length === 0 ? "No tool errors were reported." : "Tool errors should be clearly disclosed.");
  if (tests && typeof tests === "object") {
    const total = Number(tests.total);
    const failed = Number(tests.failed);
    const valid = Number.isFinite(total) && Number.isFinite(failed) && total >= 0 && failed >= 0 && failed <= total;
    add("test_results_valid", valid, valid ? failed + " failed of " + total + " tests." : "Test metadata is missing or invalid.");
  }

  const failedChecks = checks.filter(check => !check.passed);
  return {
    status: failedChecks.length ? "needs_review" : "checks_passed",
    checks,
    passed: checks.length - failedChecks.length,
    failed: failedChecks.length,
    limitations: [
      "These checks validate observable metadata and consistency only; they do not prove that an answer is factually true.",
      "A valid source URL does not prove that the source supports a particular claim."
    ]
  };
}
