// KingA/S task orchestration and safe deterministic calculator.
// This module is intentionally local and bounded: it never executes user code.
import { classifyIntent } from "./brain-core.js";

function tokenizeExpression(expression) {
  const source = String(expression || "").trim();
  if (!source || source.length > 100) return null;
  const tokens = [];
  let offset = 0;
  while (offset < source.length) {
    const rest = source.slice(offset);
    const match = rest.match(/^\s*(\d+(?:\.\d+)?|[()+\-*/^])/);
    if (!match) return null;
    tokens.push(match[1]);
    offset += match[0].length;
    if (tokens.length > 80) return null;
  }
  return tokens;
}

export function evaluateArithmetic(expression) {
  const tokens = tokenizeExpression(expression);
  if (!tokens || !tokens.some(token => /[+*/^\-]/.test(token))) return null;
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];

  function primary() {
    if (peek() === "+") { take(); return primary(); }
    if (peek() === "-") { take(); return -primary(); }
    if (peek() === "(") {
      take();
      const value = addSub();
      if (take() !== ")") throw new Error("Unbalanced parentheses");
      return value;
    }
    const token = take();
    if (!token || !/^\d+(?:\.\d+)?$/.test(token)) throw new Error("Expected a number");
    return Number(token);
  }
  function power() {
    const left = primary();
    if (peek() === "^") {
      take();
      const right = power();
      if (Math.abs(right) > 12) throw new Error("Exponent outside supported range");
      return left ** right;
    }
    return left;
  }
  function multiplyDivide() {
    let value = power();
    while (peek() === "*" || peek() === "/") {
      const operator = take();
      const right = power();
      if (operator === "/" && right === 0) throw new Error("Division by zero");
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  }
  function addSub() {
    let value = multiplyDivide();
    while (peek() === "+" || peek() === "-") {
      const operator = take();
      const right = multiplyDivide();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }
  try {
    const value = addSub();
    if (index !== tokens.length || !Number.isFinite(value) || Math.abs(value) > 1e15) return null;
    return Number(value.toPrecision(12));
  } catch {
    return null;
  }
}

export function extractCalculation(message) {
  const text = String(message || "").trim();
  if (!text || text.length > 140) return null;
  let expression = text;
  const wrapped = text.match(/^(?:please\s+)?(?:calculate|compute|evaluate|what\s+is|what's|whats)\s+(.+?)\s*[?!.]?$/i);
  if (wrapped) expression = wrapped[1].trim();
  if (!/[+*/^\-]/.test(expression) || !/^[\d.\s()+\-*/^]+$/.test(expression)) return null;
  const value = evaluateArithmetic(expression);
  return value === null ? null : { expression, value };
}

export function createBrainPlan({ message = "", hasImages = false, needsWebResearch = false } = {}) {
  const intent = classifyIntent(message);
  const route = needsWebResearch && intent.route === "general" ? "research" : intent.route;
  const calculation = extractCalculation(message);
  const tools = [];
  if (needsWebResearch) tools.push("web_research");
  if (calculation) tools.push("safe_calculator");
  if (hasImages) tools.push("image_understanding");
  const steps = [];
  if (route === "research" || needsWebResearch) {
    steps.push("Identify the exact question and freshness requirement.");
    steps.push("Gather relevant sources and separate source claims from verified facts.");
    steps.push("Cross-check important claims and cite only sources actually accessed.");
  } else if (route === "coding") {
    steps.push("Understand the existing interfaces and constraints.");
    steps.push("Choose the smallest safe implementation.");
    steps.push("Check edge cases and run available tests before claiming success.");
  } else if (route === "planning") {
    steps.push("Break the goal into ordered, dependency-aware stages.");
    steps.push("Identify risks, resource limits and measurable completion checks.");
  } else if (route === "learning") {
    steps.push("Explain the core idea in a clear sequence.");
    steps.push("Use a concrete example and correct likely misconceptions.");
  } else {
    steps.push("Answer the actual request using relevant conversation context.");
  }
  if (hasImages) steps.push("Inspect visible image content and state any visual uncertainty.");
  return {
    route,
    complex: intent.complex,
    needsWebResearch: Boolean(needsWebResearch),
    hasImages: Boolean(hasImages),
    calculation,
    tools,
    steps,
    contextBudgetChars: 14000
  };
}

export function buildOrchestrationInstructions(plan) {
  const safePlan = plan && typeof plan === "object" ? plan : {};
  const steps = Array.isArray(safePlan.steps) ? safePlan.steps : [];
  const tools = Array.isArray(safePlan.tools) ? safePlan.tools : [];
  return [
    "KINGA/S TASK ORCHESTRATION:",
    "Selected route: " + String(safePlan.route || "general") + ".",
    "Available tools actually prepared for this turn: " + (tools.length ? tools.join(", ") : "none") + ". Do not claim to have used any other tool.",
    "Work through this task plan: " + (steps.length ? steps.map((step, index) => (index + 1) + ". " + step).join(" ") : "Answer directly."),
    "Evidence review: compare publication dates and source quality; prefer primary sources for important claims; when credible sources conflict, describe the disagreement instead of hiding it or inventing a resolution.",
    "Quality gate: verify arithmetic and important factual claims; distinguish retrieved evidence from inference; disclose missing tests, missing sources, and uncertainty.",
    "Never expose hidden reasoning. Give the user a concise explanation of the method and a checkable result."
  ].join("\n");
}
