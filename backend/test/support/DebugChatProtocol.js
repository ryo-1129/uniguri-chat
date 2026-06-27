export const ClientMessageType = Object.freeze({
  UserMessage: "user.message",
});

export const ServerMessageType = Object.freeze({
  AssistantDelta: "assistant.delta",
  AssistantDone: "assistant.done",
  TokenUsage: "token.usage",
  Error: "error",
});

export function createAssistantDelta({ messageId, delta }) {
  return {
    type: ServerMessageType.AssistantDelta,
    messageId,
    delta,
  };
}

export function createAssistantDone({ messageId }) {
  return {
    type: ServerMessageType.AssistantDone,
    messageId,
  };
}

export function createTokenUsage({ usage }) {
  return {
    type: ServerMessageType.TokenUsage,
    usage: {
      parent: { ...usage.parent },
      subagents: usage.subagents.map((subagent) => ({ ...subagent })),
    },
  };
}

export function createErrorMessage(message) {
  return {
    type: ServerMessageType.Error,
    message,
  };
}
