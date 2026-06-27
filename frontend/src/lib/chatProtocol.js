import { createCodexSessionConfig } from "./codexSessionConfig.js";

export const CodexMethod = Object.freeze({
  Error: "error",
  ItemAgentMessageDelta: "item/agentMessage/delta",
  ItemCompleted: "item/completed",
  ItemStarted: "item/started",
  ThreadClosed: "thread/closed",
  ThreadStarted: "thread/started",
  ThreadStatusChanged: "thread/status/changed",
  ThreadTokenUsageUpdated: "thread/tokenUsage/updated",
  TurnAborted: "turn/aborted",
  TurnCompleted: "turn/completed",
  TurnStarted: "turn/started",
});

export function createInitializeRequest(id) {
  return {
    id,
    method: "initialize",
    params: {
      clientInfo: {
        name: "uniguri-chat",
        version: "0.1.0",
      },
      capabilities: {
        experimental: true,
        requestAttestation: false,
        mcpElicitations: false,
        suppressNotifications: [],
      },
    },
  };
}

export function createThreadStartRequest(id, config) {
  const sessionConfig = createCodexSessionConfig(config);

  return {
    id,
    method: "thread/start",
    params: {
      cwd: sessionConfig.cwd,
      approvalPolicy: sessionConfig.approvalPolicy,
      sandbox: sessionConfig.sandbox,
      ephemeral: true,
      serviceName: sessionConfig.serviceName,
      baseInstructions: sessionConfig.baseInstructions,
    },
  };
}

export function createTurnStartRequest(id, { threadId, content }) {
  return {
    id,
    method: "turn/start",
    params: {
      threadId,
      clientUserMessageId: crypto.randomUUID(),
      input: [
        {
          type: "text",
          text: content,
          text_elements: [],
        },
      ],
    },
  };
}

export function createTurnInterruptRequest(id, { threadId }) {
  return {
    id,
    method: "turn/interrupt",
    params: {
      threadId,
    },
  };
}

export function createInitializedNotification() {
  return {
    method: "initialized",
  };
}

export function createClientError(message) {
  return {
    method: CodexMethod.Error,
    params: {
      error: { message },
    },
  };
}
