export function createEmptyTokenUsage() {
  return {
    parent: createUsageBucket("Parent agent"),
    subagents: [],
  };
}

export function applyUsageEvent(tokenUsage, event) {
  const target =
    event.agentRole === "subagent"
      ? getSubagentUsage(tokenUsage, event)
      : tokenUsage.parent;

  addTokenUsage(target, {
    input: event.inputTokens,
    cached: event.cachedTokens,
    output: event.outputTokens,
  });
}

export function addTokenUsage(target, { input = 0, cached = 0, output = 0 }) {
  target.inputTokens += normalizeTokenCount(input);
  target.cachedTokens += normalizeTokenCount(cached);
  target.outputTokens += normalizeTokenCount(output);
  target.totalTokens = target.inputTokens + target.outputTokens;
}

export function estimateTokenCount(text) {
  if (!text) {
    return 0;
  }

  return Math.max(1, Math.ceil(text.trim().length / 4));
}

function createUsageBucket(name, id = undefined) {
  return {
    ...(id ? { id } : {}),
    name,
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
}

function getSubagentUsage(tokenUsage, event) {
  const id = event.agentId || event.agentName || "subagent";
  const existing = tokenUsage.subagents.find((agent) => agent.id === id);

  if (existing) {
    return existing;
  }

  const subagent = createUsageBucket(event.agentName || id, id);
  tokenUsage.subagents.push(subagent);
  return subagent;
}

function normalizeTokenCount(value) {
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : 0;
}
