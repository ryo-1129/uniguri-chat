import {
  createClientError,
  createInitializedNotification,
  createInitializeRequest,
  createThreadStartRequest,
  createTurnInterruptRequest,
  createTurnStartRequest,
} from "./chatProtocol.js";
import { defaultCodexSessionConfig } from "./codexSessionConfig.js";
import { createCodexClientRequestResponse } from "./codexClientRequestPolicy.js";
import { createJsonRpcSocket } from "./jsonRpcSocket.js";

const DEFAULT_WS_URL = "ws://localhost:8787/codex";

export function createChatSocket({
  sessionConfig = {},
  cwd = import.meta.env.VITE_CODEX_CWD || defaultCodexSessionConfig.cwd,
  onOpen,
  onClose,
  onError,
  onMessage,
  onReady,
}) {
  let nextRequestId = 1;
  let defaultThreadId = null;
  let activeTurnId = null;
  let ready = false;

  const socket = createJsonRpcSocket({
    url: import.meta.env.VITE_CODEX_WS_URL || DEFAULT_WS_URL,
    onOpen: () => {
      onOpen?.();
      initializeSession();
    },
    onClose: () => {
      ready = false;
      onClose?.();
    },
    onError,
    onRequest: (message) => {
      socket.send(createCodexClientRequestResponse(message));
      onMessage?.(message);
    },
    onNotification: (message) => {
      trackTurnLifecycle(message);
      onMessage?.(message);
    },
    onInvalidMessage: () => {
      onMessage?.(createClientError("Received an invalid Codex app-server message."));
    },
  });

  function nextId() {
    const id = nextRequestId;
    nextRequestId += 1;
    return id;
  }

  function initializeSession() {
    socket
      .request(createInitializeRequest(nextId()))
      .then(() => {
        socket.send(createInitializedNotification());
        return socket.request(
          createThreadStartRequest(nextId(), { ...sessionConfig, cwd }),
        );
      })
      .then((result) => {
        defaultThreadId = result?.thread?.id;
        ready = Boolean(defaultThreadId);
        onReady?.({ thread: result?.thread, model: result?.model, cwd: result?.cwd });
      })
      .catch((error) => {
        onError?.();
        onMessage?.(createClientError(error.message));
      });
  }

  function trackTurnLifecycle(message) {
    if (message.method === "turn/started") {
      activeTurnId = message.params?.turn?.id || activeTurnId;
    }

    if (message.method === "turn/completed" || message.method === "turn/aborted") {
      activeTurnId = null;
    }
  }

  return {
    close() {
      socket.close();
    },
    getActiveTurnId() {
      return activeTurnId;
    },
    isReady() {
      return ready && socket.isOpen();
    },
    startThread() {
      if (!socket.isOpen()) {
        onMessage?.(createClientError("Codex socket is not connected."));
        return Promise.reject(new Error("Codex socket is not connected."));
      }

      return socket
        .request(createThreadStartRequest(nextId(), { ...sessionConfig, cwd }))
        .then((result) => {
          defaultThreadId = result?.thread?.id || defaultThreadId;
          ready = Boolean(defaultThreadId);
          return result;
        });
    },
    sendUserMessage(content, targetThreadId = defaultThreadId) {
      if (!ready || !targetThreadId) {
        onMessage?.(createClientError("Codex thread is not ready yet."));
        return Promise.reject(new Error("Codex thread is not ready yet."));
      }

      return socket.request(
        createTurnStartRequest(nextId(), { threadId: targetThreadId, content }),
      );
    },
    stopTurn(targetThreadId = defaultThreadId) {
      if (!ready || !targetThreadId) {
        onMessage?.(createClientError("Codex thread is not ready yet."));
        return Promise.reject(new Error("Codex thread is not ready yet."));
      }

      return socket.request(createTurnInterruptRequest(nextId(), { threadId: targetThreadId }));
    },
  };
}
