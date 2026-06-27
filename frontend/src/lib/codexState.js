import { CodexMethod } from "./chatProtocol.js";
import {
  createThreadView,
  formatAgentsState,
  formatCollabTitle,
  formatThreadStatus,
  normalizeUsage,
  parentThreadName,
} from "./threadModel.js";

export const subagentFallbackNames = [
  "Scout",
  "Builder",
  "Reviewer",
  "Researcher",
  "Verifier",
  "Planner",
  "Analyst",
  "Editor",
];

export const initialMessages = [
  {
    id: "welcome",
    role: "system",
    createdAt: new Date().toISOString(),
    content:
      "Connected UI for the running Codex app-server. Select a thread or create a new one, then Thread Monitor will track the parent work plus any spawned sub-agents.",
  },
];

export const initialCodexState = {
  messagesByThread: {},
  status: "connecting",
  isSending: false,
  isCreatingThread: false,
  session: null,
  selectedThreadId: null,
  threads: {},
};

export function codexStateReducer(state, action) {
  switch (action.type) {
    case "socket/open":
      return { ...state, status: "initializing" };

    case "socket/close":
      return { ...state, status: "disconnected", isSending: false };

    case "socket/error":
      return { ...state, status: "error", isSending: false };

    case "session/ready":
      return applySessionReady(state, action);

    case "thread/createStarted":
      return { ...state, isCreatingThread: true };

    case "thread/createFinished":
      return { ...state, isCreatingThread: false };

    case "thread/createSucceeded":
      return {
        ...ensureThreadMessages(
          upsertThread(state, action.thread),
          action.thread?.id,
        ),
        selectedThreadId: action.thread?.id || state.selectedThreadId,
      };

    case "thread/select":
      return { ...state, selectedThreadId: action.threadId };

    case "message/submitStarted":
      return addMessage(
        { ...state, isSending: true },
        action.threadId,
        {
          id: action.messageId,
          role: "user",
          content: action.content,
        },
      );

    case "message/sendFailed":
      return addMessage(
        { ...state, isSending: false },
        action.threadId,
        {
          id: action.messageId,
          role: "system",
          content: action.errorMessage,
        },
      );

    case "turn/stopFailed":
      return addMessage(state, action.threadId, {
        id: action.messageId,
        role: "system",
        content: action.errorMessage,
      });

    case "codex/message":
      return applyCodexMessage(state, action.message, {
        systemMessageId: action.systemMessageId,
      });

    default:
      return state;
  }
}

export function getSelectedParentThreadId(state) {
  if (state.selectedThreadId) {
    return state.selectedThreadId;
  }

  return Object.values(state.threads).find((thread) => !thread.parentThreadId)?.id;
}

export function applyCodexMessage(state, message, { systemMessageId } = {}) {
  const params = message.params || {};

  if (Object.hasOwn(message, "id") && message.method) {
    return addMessage(state, getSelectedParentThreadId(state), {
      id: `request-${message.id}`,
      role: "system",
      content: `Codex requested ${message.method}; uniguri chat answered safely without blocking the turn.`,
    });
  }

  if (message.method === CodexMethod.ThreadStarted && params.thread) {
    const nextState = upsertThread(state, params.thread);
    return params.thread.parentThreadId
      ? nextState
      : ensureThreadMessages(nextState, params.thread.id);
  }

  if (message.method === CodexMethod.ThreadStatusChanged) {
    return patchThread(state, params.threadId, {
      status: formatThreadStatus(params.status),
    });
  }

  if (message.method === CodexMethod.ThreadClosed) {
    return patchThread(state, params.threadId, { status: "closed" });
  }

  if (message.method === CodexMethod.TurnStarted) {
    return patchThread(state, params.threadId, { status: "running" });
  }

  if (message.method === CodexMethod.TurnCompleted) {
    let nextState = patchThread(
      { ...state, isSending: false },
      params.threadId,
      {
        status: params.turn?.status || "idle",
        lastError: params.turn?.error?.message || null,
      },
    );

    if (params.turn?.error?.message) {
      nextState = addMessage(nextState, params.threadId, {
        id: `error-${params.turn.id}`,
        role: "system",
        content: params.turn.error.message,
      });
    }

    return nextState;
  }

  if (message.method === CodexMethod.TurnAborted) {
    return patchThread(
      { ...state, isSending: false },
      params.threadId,
      {
        status: "aborted",
        lastError: params.reason || null,
      },
    );
  }

  if (message.method === CodexMethod.ThreadTokenUsageUpdated) {
    return applyTokenUsageUpdate(state, params);
  }

  if (
    message.method === CodexMethod.ItemStarted ||
    message.method === CodexMethod.ItemCompleted
  ) {
    return handleItem(state, params.threadId, params.item, message.method);
  }

  if (message.method === CodexMethod.ItemAgentMessageDelta) {
    return appendAgentDelta(state, params.threadId, params.itemId, params.delta);
  }

  if (message.method === CodexMethod.Error) {
    return addMessage(
      { ...state, isSending: false },
      getSelectedParentThreadId(state),
      {
        id: systemMessageId || `error-${Date.now()}`,
        role: "system",
        content: params.error?.message || "Codex app-server error.",
      },
    );
  }

  return state;
}

function applySessionReady(state, action) {
  let nextState = {
    ...state,
    status: "ready",
    session: {
      model: action.model,
      cwd: action.cwd,
    },
  };

  if (action.thread) {
    nextState = upsertThread(nextState, action.thread);
    nextState = ensureThreadMessages(nextState, action.thread.id);
    nextState = {
      ...nextState,
      selectedThreadId: action.thread.id,
    };
  }

  return nextState;
}

function applyTokenUsageUpdate(state, params) {
  const tokenUsage = params.tokenUsage || {};
  let nextState = patchThread(state, params.threadId, {
    usage: normalizeUsage(
      tokenUsage.total ||
        tokenUsage.totalTokenUsage ||
        tokenUsage.total_token_usage ||
        tokenUsage,
    ),
  });

  for (const subagent of tokenUsage.subagents || tokenUsage.subAgents || []) {
    const agentId = subagent.id || subagent.agentId || subagent.agent_thread_id;
    if (!agentId) {
      continue;
    }

    nextState = patchThread(nextState, agentId, {
      parentThreadId: params.threadId,
      name: getAgentDisplayName(subagent),
      usage: normalizeUsage(subagent.usage || subagent.tokenUsage || subagent),
    });
  }

  return nextState;
}

function upsertThread(state, thread) {
  if (!thread?.id) {
    return state;
  }

  const existing = state.threads[thread.id];
  const parentThreadId = thread.parentThreadId || existing?.parentThreadId || null;
  const name = resolveThreadName({
    thread,
    existing,
    current: state.threads,
    parentThreadId,
  });

  return {
    ...state,
    threads: {
      ...state.threads,
      [thread.id]: {
        ...createThreadView({ ...thread, parentThreadId, name }),
        ...(existing || {}),
        id: thread.id,
        name,
        parentThreadId,
        status: formatThreadStatus(thread.status),
      },
    },
  };
}

function patchThread(state, threadId, patch) {
  if (!threadId) {
    return state;
  }

  const existing = state.threads[threadId];
  const parentThreadId = patch.parentThreadId || existing?.parentThreadId || null;
  const name =
    patch.name ||
    (isReusableExistingName(existing?.name, parentThreadId) ? existing.name : null) ||
    resolveThreadName({
      thread: { id: threadId, parentThreadId },
      existing,
      current: state.threads,
      parentThreadId,
    });

  return {
    ...state,
    threads: {
      ...state.threads,
      [threadId]: {
        ...(existing || createThreadView({ id: threadId, parentThreadId, name })),
        ...patch,
        name,
        parentThreadId,
      },
    },
  };
}

function handleItem(state, threadId, item, method) {
  if (!item) {
    return state;
  }

  let nextState = state;
  const spawnedThreadId = item.newThreadId || item.new_thread_id;
  if (spawnedThreadId) {
    nextState = patchThread(nextState, spawnedThreadId, {
      parentThreadId: threadId,
      name: getAgentDisplayName(item),
      status: item.status,
    });
  }

  if (item.type === "userMessage" && method === CodexMethod.ItemCompleted) {
    return nextState;
  }

  if (item.type === "agentMessage") {
    nextState = setThreadTranscript(nextState, threadId, item.id, {
      kind: "assistant",
      title: "assistant",
      text: item.text || "",
    });
    return isParentThread(nextState, threadId)
      ? upsertMessage(nextState, threadId, {
          id: item.id,
          role: "assistant",
          content: item.text || "",
        })
      : nextState;
  }

  if (item.type === "collabAgentToolCall") {
    nextState = setThreadTranscript(nextState, threadId, item.id, {
      kind: "subagent-call",
      title: formatCollabTitle(item),
      text: item.prompt || formatAgentsState(item.agentsStates) || item.status,
    });
    for (const receiverThreadId of item.receiverThreadIds || []) {
      nextState = patchThread(nextState, receiverThreadId, {
        parentThreadId: item.senderThreadId || threadId,
        name: getAgentDisplayName(item.agentsStates?.[receiverThreadId]),
        status: item.status,
      });
    }
    return nextState;
  }

  if (item.type === "subAgentActivity") {
    nextState = patchThread(nextState, item.agentThreadId, {
      parentThreadId: threadId,
      name: item.agentPath || null,
      status: item.kind,
    });
    return setThreadTranscript(nextState, threadId, item.id, {
      kind: "subagent-activity",
      title: `sub-agent ${item.kind}`,
      text: item.agentPath || "Sub-agent activity",
    });
  }

  if (item.type === "reasoning") {
    return setThreadTranscript(nextState, threadId, item.id, {
      kind: "reasoning",
      title: "reasoning",
      text: [...(item.summary || []), ...(item.content || [])].join("\n"),
    });
  }

  if (item.type === "plan") {
    return setThreadTranscript(nextState, threadId, item.id, {
      kind: "plan",
      title: "plan",
      text: item.text,
    });
  }

  return nextState;
}

function appendAgentDelta(state, threadId, itemId, delta) {
  let nextState = patchThreadTranscript(state, threadId, itemId, {
    kind: "assistant",
    title: "assistant",
    appendText: delta || "",
  });

  if (isParentThread(nextState, threadId)) {
    nextState = upsertAssistantMessage(nextState, threadId, itemId, delta || "");
  }

  return nextState;
}

function setThreadTranscript(state, threadId, itemId, entry) {
  return patchThreadTranscript(state, threadId, itemId, {
    ...entry,
    replaceText: entry.text,
  });
}

function patchThreadTranscript(state, threadId, itemId, patch) {
  if (!threadId || !itemId) {
    return state;
  }

  const thread = state.threads[threadId] || createThreadView({ id: threadId });
  const entries = thread.entries || [];
  const existing = entries.find((entry) => entry.id === itemId);
  const text = patch.replaceText ?? `${existing?.text || ""}${patch.appendText || ""}`;
  const nextEntry = {
    id: itemId,
    kind: patch.kind || existing?.kind || "event",
    title: patch.title || existing?.title || "event",
    text,
  };
  const nextEntries = existing
    ? entries.map((entry) => (entry.id === itemId ? nextEntry : entry))
    : [...entries, nextEntry];

  return {
    ...state,
    threads: {
      ...state.threads,
      [threadId]: {
        ...thread,
        entries: nextEntries,
      },
    },
  };
}

function ensureThreadMessages(state, threadId) {
  if (!threadId) {
    return state;
  }

  return {
    ...state,
    messagesByThread: {
      ...state.messagesByThread,
      [threadId]: state.messagesByThread[threadId] || initialMessages,
    },
  };
}

function addMessage(state, threadId, message) {
  if (!threadId) {
    return state;
  }

  const nextMessage = withMessageTimestamp(message);

  return {
    ...state,
    messagesByThread: {
      ...state.messagesByThread,
      [threadId]: [
        ...(state.messagesByThread[threadId] || initialMessages),
        nextMessage,
      ],
    },
  };
}

function upsertMessage(state, threadId, message) {
  if (!threadId) {
    return state;
  }

  const messages = state.messagesByThread[threadId] || initialMessages;
  const existing = messages.find((item) => item.id === message.id);
  const nextMessage = withMessageTimestamp({
    createdAt: existing?.createdAt,
    ...message,
  });
  const nextMessages = existing
    ? messages.map((item) => (item.id === message.id ? nextMessage : item))
    : [...messages, nextMessage];

  return {
    ...state,
    messagesByThread: {
      ...state.messagesByThread,
      [threadId]: nextMessages,
    },
  };
}

function upsertAssistantMessage(state, threadId, messageId, delta) {
  if (!threadId) {
    return state;
  }

  const messages = state.messagesByThread[threadId] || initialMessages;
  const existing = messages.find((message) => message.id === messageId);
  const nextMessages = existing
    ? messages.map((message) =>
        message.id === messageId
          ? { ...message, content: `${message.content}${delta}` }
          : message,
      )
    : [
        ...messages,
        withMessageTimestamp({
          id: messageId,
          role: "assistant",
          content: delta,
        }),
      ];

  return {
    ...state,
    messagesByThread: {
      ...state.messagesByThread,
      [threadId]: nextMessages,
    },
  };
}

function isParentThread(state, threadId) {
  const thread = state.threads[threadId];
  return !thread?.parentThreadId;
}

export function withMessageTimestamp(message) {
  return {
    ...message,
    createdAt: message.createdAt || new Date().toISOString(),
  };
}

export function resolveThreadName({ thread, existing, current, parentThreadId }) {
  if (!parentThreadId) {
    return parentThreadName;
  }

  const candidate = getAgentDisplayName(thread);
  if (candidate) {
    return candidate;
  }

  if (isReusableExistingName(existing?.name, parentThreadId)) {
    return existing.name;
  }

  const siblingNames = new Set(
    Object.values(current)
      .filter((item) => item.parentThreadId === parentThreadId && item.id !== thread.id)
      .map((item) => item.name),
  );

  return (
    subagentFallbackNames.find((name) => !siblingNames.has(name)) ||
    `Agent ${siblingNames.size + 1}`
  );
}

export function getAgentDisplayName(agent) {
  if (!agent) {
    return null;
  }

  return (
    agent.agentNickname ||
    agent.agent_nickname ||
    agent.name ||
    agent.threadName ||
    agent.thread_name ||
    agent.newAgentNickname ||
    agent.new_agent_nickname ||
    agent.agentRole ||
    agent.agent_role ||
    agent.newAgentRole ||
    agent.new_agent_role ||
    null
  );
}

export function isReusableExistingName(name, parentThreadId) {
  if (!name) {
    return false;
  }

  if (name === "Sub-agent") {
    return false;
  }

  if (parentThreadId && name === parentThreadName) {
    return false;
  }

  return true;
}
