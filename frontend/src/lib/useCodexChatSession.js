import { useEffect, useReducer, useRef } from "react";
import { createChatSocket } from "./chatSocket.js";
import {
  codexStateReducer,
  getSelectedParentThreadId,
  initialCodexState,
} from "./codexState.js";

export function useCodexChatSession() {
  const [state, dispatch] = useReducer(codexStateReducer, initialCodexState);
  const socketRef = useRef(null);
  const stateRef = useRef(state);

  useEffect(() => {
    const socket = createChatSocket({
      onOpen: () => dispatch({ type: "socket/open" }),
      onClose: () => dispatch({ type: "socket/close" }),
      onError: () => dispatch({ type: "socket/error" }),
      onReady: ({ thread, model, cwd }) => {
        dispatch({ type: "session/ready", thread, model, cwd });
      },
      onMessage: (message) =>
        dispatch({
          type: "codex/message",
          message,
          systemMessageId: crypto.randomUUID(),
        }),
    });

    socketRef.current = socket;
    return () => socket.close();
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  function selectThread(threadId) {
    dispatch({ type: "thread/select", threadId });
  }

  function submitMessage({ content, threadId }) {
    const text = content.trim();

    if (!text || !threadId || state.isSending || !socketRef.current?.isReady()) {
      return false;
    }

    dispatch({
      type: "message/submitStarted",
      threadId,
      messageId: crypto.randomUUID(),
      content: text,
    });

    socketRef.current.sendUserMessage(text, threadId).catch((error) => {
      dispatch({
        type: "message/sendFailed",
        threadId,
        messageId: crypto.randomUUID(),
        errorMessage: error.message,
      });
    });

    return true;
  }

  function stopTurn(threadId) {
    if (!threadId || !state.isSending || !socketRef.current?.isReady()) {
      return;
    }

    socketRef.current.stopTurn(threadId).catch((error) => {
      dispatch({
        type: "turn/stopFailed",
        threadId,
        messageId: crypto.randomUUID(),
        errorMessage: error.message,
      });
    });
  }

  function createNewThread() {
    if (state.isCreatingThread || !socketRef.current?.isReady()) {
      return;
    }

    dispatch({ type: "thread/createStarted" });
    socketRef.current
      .startThread()
      .then((result) => {
        if (result?.thread) {
          dispatch({ type: "thread/createSucceeded", thread: result.thread });
        }
      })
      .catch((error) => {
        dispatch({
          type: "message/sendFailed",
          threadId: getSelectedParentThreadId(stateRef.current),
          messageId: crypto.randomUUID(),
          errorMessage: error.message,
        });
      })
      .finally(() => dispatch({ type: "thread/createFinished" }));
  }

  return {
    state,
    createNewThread,
    selectThread,
    stopTurn,
    submitMessage,
  };
}
