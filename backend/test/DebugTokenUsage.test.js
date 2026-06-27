import test from "node:test";
import assert from "node:assert/strict";
import {
  addTokenUsage,
  applyUsageEvent,
  createEmptyTokenUsage,
  estimateTokenCount,
} from "./support/DebugTokenUsage.js";

test("createEmptyTokenUsage creates independent usage trees", () => {
  const first = createEmptyTokenUsage();
  const second = createEmptyTokenUsage();

  first.subagents.push({ id: "reader" });
  first.parent.inputTokens = 10;

  assert.equal(second.parent.inputTokens, 0);
  assert.deepEqual(second.subagents, []);
});

test("addTokenUsage normalizes invalid and fractional token counts", () => {
  const usage = createEmptyTokenUsage().parent;

  addTokenUsage(usage, {
    input: 1.2,
    cached: -4,
    output: Number.NaN,
  });

  assert.deepEqual(usage, {
    name: "Parent agent",
    inputTokens: 2,
    cachedTokens: 0,
    outputTokens: 0,
    totalTokens: 2,
  });
});

test("applyUsageEvent aggregates subagents by stable id", () => {
  const usage = createEmptyTokenUsage();

  applyUsageEvent(usage, {
    agentRole: "subagent",
    agentId: "reader",
    agentName: "Reader",
    inputTokens: 4,
    cachedTokens: 1,
    outputTokens: 2,
  });
  applyUsageEvent(usage, {
    agentRole: "subagent",
    agentId: "reader",
    agentName: "Reader",
    inputTokens: 6,
    cachedTokens: 2,
    outputTokens: 3,
  });

  assert.deepEqual(usage.subagents, [
    {
      id: "reader",
      name: "Reader",
      inputTokens: 10,
      cachedTokens: 3,
      outputTokens: 5,
      totalTokens: 15,
    },
  ]);
});

test("estimateTokenCount is stable for empty and short text", () => {
  assert.equal(estimateTokenCount(""), 0);
  assert.equal(estimateTokenCount("hi"), 1);
  assert.equal(estimateTokenCount("Inspect this"), 3);
});
