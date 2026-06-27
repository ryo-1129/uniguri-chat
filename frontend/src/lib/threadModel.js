export const emptyUsage = Object.freeze({
  totalTokens: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  reasoningOutputTokens: 0,
});

export const parentThreadName = "Uniguri";

export function createThreadView(thread) {
  return {
    id: thread.id,
    name:
      thread.name ||
      (thread.parentThreadId ? "Sub-agent" : parentThreadName),
    parentThreadId: thread.parentThreadId || null,
    status: formatThreadStatus(thread.status) || "idle",
    entries: [],
    usage: normalizeUsage(),
    lastError: null,
  };
}

export function normalizeUsage(usage = emptyUsage) {
  return {
    totalTokens: normalizeNumber(usage?.totalTokens ?? usage?.total_tokens),
    inputTokens: normalizeNumber(usage?.inputTokens ?? usage?.input_tokens),
    cachedInputTokens: normalizeNumber(
      usage?.cachedInputTokens ?? usage?.cached_input_tokens,
    ),
    outputTokens: normalizeNumber(usage?.outputTokens ?? usage?.output_tokens),
    reasoningOutputTokens: normalizeNumber(
      usage?.reasoningOutputTokens ?? usage?.reasoning_output_tokens,
    ),
  };
}

export function totalTokens({ parent, subagents }) {
  return [parent, ...subagents].reduce(
    (sum, thread) => sum + normalizeUsage(thread.usage).totalTokens,
    0,
  );
}

export function formatThreadSummary({ subagents }) {
  return `1 parent / ${subagents.length} sub-agent${subagents.length === 1 ? "" : "s"}`;
}

export function formatTokenCount(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatThreadStatus(status) {
  if (!status) {
    return "idle";
  }

  if (typeof status === "string") {
    return status;
  }

  return status.type || "idle";
}

export function formatCollabTitle(item) {
  const receivers = item.receiverThreadIds?.length || 0;
  return `${item.tool} / ${item.status}${receivers ? ` / ${receivers} target` : ""}`;
}

export function formatAgentsState(states) {
  if (!states) {
    return "";
  }

  return Object.entries(states)
    .map(([id, state]) => `${state?.name || id}: ${state?.status || "updated"}`)
    .join("\n");
}

export function sortThreads(threads) {
  return Object.values(threads).sort((left, right) => {
    if (!left.parentThreadId && right.parentThreadId) {
      return -1;
    }
    if (left.parentThreadId && !right.parentThreadId) {
      return 1;
    }
    return left.name.localeCompare(right.name);
  });
}

export function getThreadFamily(threads, rootThreadId) {
  const allThreads = Object.values(threads);
  const root = threads[rootThreadId];
  if (!root) {
    return {};
  }

  const family = { [root.id]: root };
  const queue = [root.id];

  while (queue.length > 0) {
    const parentId = queue.shift();
    for (const thread of allThreads) {
      if (thread.parentThreadId !== parentId || family[thread.id]) {
        continue;
      }
      family[thread.id] = thread;
      queue.push(thread.id);
    }
  }

  return family;
}

export function buildThreadGraph(threads, parentThreadId) {
  if (threads.length === 0) {
    return { nodes: [], edges: [], width: 520, height: 180 };
  }

  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const root =
    byId.get(parentThreadId) ||
    threads.find((thread) => !thread.parentThreadId) ||
    threads[0];
  const childrenByParent = new Map();

  for (const thread of threads) {
    if (!thread.parentThreadId) {
      continue;
    }
    const children = childrenByParent.get(thread.parentThreadId) || [];
    children.push(thread);
    childrenByParent.set(thread.parentThreadId, children);
  }

  for (const children of childrenByParent.values()) {
    children.sort((left, right) => left.name.localeCompare(right.name));
  }

  const levels = [];
  const seen = new Set();
  const queue = [{ thread: root, depth: 0 }];

  while (queue.length > 0) {
    const { thread, depth } = queue.shift();
    if (!thread || seen.has(thread.id)) {
      continue;
    }
    seen.add(thread.id);
    levels[depth] = levels[depth] || [];
    levels[depth].push(thread);

    for (const child of childrenByParent.get(thread.id) || []) {
      queue.push({ thread: child, depth: depth + 1 });
    }
  }

  for (const thread of threads) {
    if (!seen.has(thread.id)) {
      levels[0] = levels[0] || [];
      levels[0].push(thread);
    }
  }

  const columnGap = 250;
  const rowGap = 96;
  const nodeWidth = 206;
  const nodeHeight = 68;
  const maxRows = Math.max(...levels.map((level) => level.length));
  const width = Math.max(520, levels.length * columnGap + nodeWidth);
  const height = Math.max(180, maxRows * rowGap + nodeHeight);
  const positions = new Map();

  levels.forEach((level, depth) => {
    const levelHeight = (level.length - 1) * rowGap + nodeHeight;
    const topOffset = Math.max(0, (height - levelHeight) / 2);

    level.forEach((thread, index) => {
      positions.set(thread.id, {
        id: thread.id,
        name: thread.name,
        status: thread.status,
        isParent: thread.id === root.id,
        x: depth * columnGap,
        y: topOffset + index * rowGap,
      });
    });
  });

  const nodes = Array.from(positions.values());
  const edges = threads
    .filter(
      (thread) =>
        thread.parentThreadId &&
        positions.has(thread.parentThreadId) &&
        positions.has(thread.id),
    )
    .map((thread) => {
      const from = positions.get(thread.parentThreadId);
      const to = positions.get(thread.id);
      return {
        from: { ...from, x: from.x + nodeWidth, y: from.y + nodeHeight / 2 },
        to: { ...to, y: to.y + nodeHeight / 2 },
      };
    });

  return { nodes, edges, width, height };
}

function normalizeNumber(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
