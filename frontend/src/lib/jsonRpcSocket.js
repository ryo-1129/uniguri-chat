export function createJsonRpcSocket({
  url,
  onOpen,
  onClose,
  onError,
  onNotification,
  onRequest,
  onInvalidMessage,
}) {
  const socket = new WebSocket(url);
  const pending = new Map();

  socket.addEventListener("open", () => {
    onOpen?.();
  });

  socket.addEventListener("close", () => {
    rejectPending(new Error("Codex socket closed."));
    onClose?.();
  });

  socket.addEventListener("error", () => {
    onError?.();
  });

  socket.addEventListener("message", (event) => {
    try {
      const message = JSON.parse(event.data);

      if (Object.hasOwn(message, "id") && !message.method) {
        resolveRequest(message);
        return;
      }

      if (Object.hasOwn(message, "id") && message.method) {
        onRequest?.(message);
        return;
      }

      onNotification?.(message);
    } catch {
      onInvalidMessage?.();
    }
  });

  function request(message) {
    return new Promise((resolve, reject) => {
      pending.set(message.id, { resolve, reject });
      send(message);
    });
  }

  function resolveRequest(message) {
    const waiter = pending.get(message.id);

    if (!waiter) {
      return;
    }

    pending.delete(message.id);

    if (message.error) {
      waiter.reject(new Error(formatJsonRpcError(message.error)));
      return;
    }

    waiter.resolve(message.result);
  }

  function rejectPending(error) {
    for (const waiter of pending.values()) {
      waiter.reject(error);
    }
    pending.clear();
  }

  function send(message) {
    socket.send(JSON.stringify(message));
  }

  return {
    close() {
      socket.close();
    },
    isOpen() {
      return socket.readyState === WebSocket.OPEN;
    },
    request,
    send,
  };
}

function formatJsonRpcError(error) {
  if (typeof error === "string") {
    return error;
  }

  return error?.message || "Codex app-server request failed.";
}
