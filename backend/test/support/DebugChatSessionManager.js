import { randomUUID } from "node:crypto";
import {
  createAssistantDelta,
  createAssistantDone,
  createTokenUsage,
} from "./DebugChatProtocol.js";
import {
  addTokenUsage,
  applyUsageEvent,
  createEmptyTokenUsage,
  estimateTokenCount,
} from "./DebugTokenUsage.js";

export class DebugChatSessionManager {
  constructor({ codexClient, logger }) {
    this.codexClient = codexClient;
    this.logger = logger;
    this.sessions = new Map();
  }

  openSession(sessionId) {
    const existing = this.sessions.get(sessionId);

    if (existing) {
      return existing;
    }

    const session = {
      id: sessionId,
      messages: [],
      tokenUsage: createEmptyTokenUsage(),
      createdAt: new Date().toISOString(),
    };

    this.sessions.set(sessionId, session);
    this.logger.info("session.opened", { sessionId, threadId: sessionId });
    this.logger.info("thread.started", {
      sessionId,
      threadId: sessionId,
      parentThreadId: null,
      metadata: {
        thread: {
          id: sessionId,
          name: "Uniguri",
          parentThreadId: null,
          status: "idle",
        },
      },
    });
    return session;
  }

  closeSession(sessionId) {
    this.sessions.delete(sessionId);
    this.logger.info("session.closed", { sessionId, threadId: sessionId });
  }

  async *sendUserMessage({ session, content }) {
    const turnId = randomUUID();
    const userMessage = {
      id: randomUUID(),
      role: "user",
      content,
      createdAt: new Date().toISOString(),
    };

    session.messages.push(userMessage);
    addTokenUsage(session.tokenUsage.parent, {
      input: estimateTokenCount(content),
    });
    this.logger.info("turn.started", {
      sessionId: session.id,
      threadId: session.id,
      turnId,
      metadata: { turn: { id: turnId, status: "running" } },
    });
    this.logger.info("item.completed", {
      sessionId: session.id,
      threadId: session.id,
      turnId,
      itemId: userMessage.id,
      metadata: {
        item: {
          id: userMessage.id,
          type: "userMessage",
          text: content,
          status: "completed",
        },
      },
    });

    const assistantMessageId = randomUUID();
    let assistantContent = "";

    this.logger.info("item.started", {
      sessionId: session.id,
      threadId: session.id,
      turnId,
      itemId: assistantMessageId,
      metadata: {
        item: {
          id: assistantMessageId,
          type: "agentMessage",
          status: "running",
        },
      },
    });
    logTokenUsageSnapshot(this.logger, { session, turnId });
    yield createTokenUsage({ usage: session.tokenUsage });

    for await (const event of this.codexClient.sendMessage({
      session,
      message: userMessage,
    })) {
      if (event.type === "delta") {
        assistantContent += event.content;
        addTokenUsage(session.tokenUsage.parent, {
          output: estimateTokenCount(event.content),
        });
        yield createAssistantDelta({
          messageId: assistantMessageId,
          delta: event.content,
        });
      }

      if (event.type === "token_usage") {
        applyUsageEvent(session.tokenUsage, event);
        logTokenUsageSnapshot(this.logger, { session, turnId });
        yield createTokenUsage({ usage: session.tokenUsage });
      }
    }

    session.messages.push({
      id: assistantMessageId,
      role: "assistant",
      content: assistantContent,
      createdAt: new Date().toISOString(),
    });

    this.logger.info("item.completed", {
      sessionId: session.id,
      threadId: session.id,
      turnId,
      itemId: assistantMessageId,
      metadata: {
        item: {
          id: assistantMessageId,
          type: "agentMessage",
          text: assistantContent,
          status: "completed",
        },
      },
    });
    this.logger.info("turn.completed", {
      sessionId: session.id,
      threadId: session.id,
      turnId,
      metadata: { turn: { id: turnId, status: "completed" } },
    });
    logTokenUsageSnapshot(this.logger, { session, turnId });
    yield createTokenUsage({ usage: session.tokenUsage });
    yield createAssistantDone({ messageId: assistantMessageId });
  }
}

function logTokenUsageSnapshot(logger, { session, turnId }) {
  logger.info("token_usage.updated", {
    sessionId: session.id,
    threadId: session.id,
    parentThreadId: null,
    turnId,
    agentId: null,
    agentName: "Uniguri",
    scope: "parent",
    usage: normalizeUsageForLog(session.tokenUsage.parent),
  });

  for (const subagent of session.tokenUsage.subagents) {
    logger.info("token_usage.updated", {
      sessionId: session.id,
      threadId: subagent.id,
      parentThreadId: session.id,
      turnId,
      agentId: subagent.id,
      agentName: subagent.name,
      scope: "subagent",
      usage: normalizeUsageForLog(subagent),
    });
  }
}

function normalizeUsageForLog(usage) {
  return {
    totalTokens: usage.totalTokens || 0,
    inputTokens: usage.inputTokens || 0,
    cachedInputTokens: usage.cachedTokens || usage.cachedInputTokens || 0,
    outputTokens: usage.outputTokens || 0,
    reasoningOutputTokens: usage.reasoningOutputTokens || 0,
  };
}
