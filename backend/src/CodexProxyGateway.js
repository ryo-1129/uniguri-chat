import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";

const CODEX_EVENT_METHODS = Object.freeze({
  error: "error",
  "item/completed": "item.completed",
  "item/started": "item.started",
  "thread/closed": "thread.status_changed",
  "thread/started": "thread.started",
  "thread/status/changed": "thread.status_changed",
  "thread/tokenUsage/updated": "token_usage.updated",
  "turn/aborted": "turn.aborted",
  "turn/completed": "turn.completed",
  "turn/started": "turn.started",
});

export class CodexProxyGateway {
  constructor({ upstreamUrl, logger }) {
    this.upstreamUrl = upstreamUrl;
    this.logger = logger;
    this.wss = new WebSocketServer({ noServer: true });
  }

  handleUpgrade(request, socket, head) {
    this.wss.handleUpgrade(request, socket, head, (webSocket) => {
      this.handleConnection(webSocket);
    });
  }

  handleConnection(webSocket) {
    const sessionId = randomUUID();
    const upstream = new WebSocket(this.upstreamUrl);
    const pendingMessages = [];
    const pendingRequests = new Map();
    let closed = false;

    this.logger.info("session.opened", { sessionId });

    this.logger.info("codex_proxy.connecting", {
      sessionId,
      upstreamUrl: this.upstreamUrl,
    });

    upstream.on("open", () => {
      this.logger.info("codex_proxy.connected", {
        sessionId,
        upstreamUrl: this.upstreamUrl,
      });
      while (pendingMessages.length > 0 && upstream.readyState === WebSocket.OPEN) {
        const pending = pendingMessages.shift();
        upstream.send(pending.message, { binary: pending.isBinary });
      }
    });

    upstream.on("message", (message, isBinary) => {
      this.logUpstreamMessage({ sessionId, message, pendingRequests });
      if (webSocket.readyState === WebSocket.OPEN) {
        webSocket.send(message, { binary: isBinary });
      }
    });

    webSocket.on("message", (message, isBinary) => {
      this.trackClientMessage({ message, pendingRequests });
      if (upstream.readyState === WebSocket.OPEN) {
        upstream.send(message, { binary: isBinary });
        return;
      }

      pendingMessages.push({ message, isBinary });
    });

    upstream.on("error", (error) => {
      this.logger.error("codex_proxy.upstream_error", {
        sessionId,
        error: error.message,
      });
      if (webSocket.readyState === WebSocket.OPEN) {
        webSocket.send(
          JSON.stringify({
            method: "error",
            params: {
              error: {
                message: `Codex app-server proxy error: ${error.message}`,
              },
            },
          }),
        );
      }
    });

    webSocket.on("close", (code, reason) => {
      this.logger.info("codex_proxy.client_closed", {
        sessionId,
        code,
        reason: reason.toString(),
      });
      closeSession();
      upstream.close();
    });

    upstream.on("close", (code, reason) => {
      this.logger.info("codex_proxy.upstream_closed", {
        sessionId,
        code,
        reason: reason.toString(),
      });
      closeSession();
      webSocket.close();
    });

    const closeSession = () => {
      if (closed) {
        return;
      }

      closed = true;
      this.logger.info("session.closed", { sessionId });
    };
  }

  trackClientMessage({ message, pendingRequests }) {
    const payload = parseJsonMessage(message);

    if (!payload?.id || typeof payload.method !== "string") {
      return;
    }

    pendingRequests.set(payload.id, payload.method);
  }

  logUpstreamMessage({ sessionId, message, pendingRequests }) {
    const payload = parseJsonMessage(message);

    if (!payload) {
      return;
    }

    if (payload.id && pendingRequests.has(payload.id)) {
      this.logResponse({
        sessionId,
        method: pendingRequests.get(payload.id),
        result: payload.result,
        error: payload.error,
      });
      pendingRequests.delete(payload.id);
    }

    if (typeof payload.method === "string") {
      this.logCodexEvent({
        sessionId,
        method: payload.method,
        params: payload.params || {},
      });
    }
  }

  logResponse({ sessionId, method, result, error }) {
    if (error) {
      this.logger.error("error", {
        sessionId,
        error: error.message || String(error),
        metadata: { method, error },
      });
      return;
    }

    if (method === "thread/start" && result?.thread) {
      this.logCodexEvent({
        sessionId,
        method: "thread/started",
        params: { thread: result.thread },
      });
    }
  }

  logCodexEvent({ sessionId, method, params }) {
    const event = CODEX_EVENT_METHODS[method];

    if (!event) {
      return;
    }

    if (event === "token_usage.updated") {
      this.logTokenUsage({ sessionId, method, params });
      return;
    }

    this.logger.info(event, createCodexRecord({ sessionId, method, params }));
  }

  logTokenUsage({ sessionId, method, params }) {
    const threadId = params.threadId || params.thread?.id || null;
    const parentThreadId = params.parentThreadId || params.thread?.parentThreadId || null;
    const tokenUsage = params.tokenUsage || params.usage || {};
    const parentUsage =
      tokenUsage.parent ||
      tokenUsage.total ||
      tokenUsage.totalTokenUsage ||
      tokenUsage.total_token_usage ||
      tokenUsage;

    this.logger.info("token_usage.updated", {
      sessionId,
      threadId,
      parentThreadId,
      agentId: null,
      agentName: "Uniguri",
      scope: "parent",
      usage: normalizeUsage(parentUsage),
      metadata: { method },
    });

    for (const subagent of tokenUsage.subagents || tokenUsage.subAgents || []) {
      const agentId = subagent.id || subagent.agentId || subagent.agent_thread_id || null;
      this.logger.info("token_usage.updated", {
        sessionId,
        threadId: agentId || subagent.threadId || threadId,
        parentThreadId: threadId || parentThreadId,
        agentId,
        agentName: subagent.name || subagent.agentName || subagent.agent_name || null,
        scope: "subagent",
        usage: normalizeUsage(subagent.usage || subagent.tokenUsage || subagent),
        metadata: { method },
      });
    }
  }
}

function createCodexRecord({ sessionId, method, params }) {
  const item = params.item || null;
  const thread = params.thread || null;
  const turn = params.turn || null;
  const threadId = params.threadId || thread?.id || item?.threadId || turn?.threadId || null;

  return {
    sessionId,
    threadId,
    parentThreadId: params.parentThreadId || thread?.parentThreadId || null,
    turnId: params.turnId || turn?.id || item?.turnId || null,
    itemId: params.itemId || item?.id || null,
    metadata: {
      method,
      ...(thread ? { thread } : {}),
      ...(turn ? { turn } : {}),
      ...(item ? { item } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.error ? { error: params.error } : {}),
    },
  };
}

function parseJsonMessage(message) {
  try {
    const text = Buffer.isBuffer(message) ? message.toString("utf8") : String(message);
    const payload = JSON.parse(text);
    return payload && typeof payload === "object" ? payload : null;
  } catch {
    return null;
  }
}

function normalizeUsage(usage) {
  return {
    totalTokens: numberValue(
      usage.totalTokens,
      usage.total_tokens,
      usage.total,
    ),
    inputTokens: numberValue(
      usage.inputTokens,
      usage.input_tokens,
      usage.input,
      usage.promptTokens,
      usage.prompt_tokens,
    ),
    cachedInputTokens: numberValue(
      usage.cachedInputTokens,
      usage.cached_input_tokens,
      usage.cachedTokens,
      usage.cached_tokens,
      usage.cached,
    ),
    outputTokens: numberValue(
      usage.outputTokens,
      usage.output_tokens,
      usage.output,
      usage.completionTokens,
      usage.completion_tokens,
    ),
    reasoningOutputTokens: numberValue(
      usage.reasoningOutputTokens,
      usage.reasoning_output_tokens,
      usage.reasoningTokens,
      usage.reasoning_tokens,
    ),
  };
}

function numberValue(...values) {
  const value = values.find((candidate) => Number.isFinite(candidate));
  return value || 0;
}
