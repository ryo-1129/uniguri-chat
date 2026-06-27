import test from "node:test";
import assert from "node:assert/strict";
import {
  applyCodexMessage,
  codexStateReducer,
  initialCodexState,
} from "../src/lib/codexState.js";

test("session/ready stores the initial parent thread", () => {
  const state = codexStateReducer(initialCodexState, {
    type: "session/ready",
    model: "gpt-test",
    cwd: "C:\\repo",
    thread: {
      id: "thread-1",
      status: "idle",
    },
  });

  assert.equal(state.status, "ready");
  assert.equal(state.session.model, "gpt-test");
  assert.equal(state.selectedThreadId, "thread-1");
  assert.equal(state.threads["thread-1"].name, "Uniguri");
  assert.equal(state.messagesByThread["thread-1"].length, 1);
});

test("Codex agent delta appends transcript and parent chat message", () => {
  const readyState = codexStateReducer(initialCodexState, {
    type: "session/ready",
    thread: { id: "parent" },
  });

  const first = applyCodexMessage(readyState, {
    method: "item/agentMessage/delta",
    params: {
      threadId: "parent",
      itemId: "assistant-1",
      delta: "hello",
    },
  });
  const second = applyCodexMessage(first, {
    method: "item/agentMessage/delta",
    params: {
      threadId: "parent",
      itemId: "assistant-1",
      delta: " world",
    },
  });

  assert.equal(second.threads.parent.entries[0].text, "hello world");
  assert.equal(
    second.messagesByThread.parent.at(-1).content,
    "hello world",
  );
});

test("token usage events create subagent thread rows", () => {
  const readyState = codexStateReducer(initialCodexState, {
    type: "session/ready",
    thread: { id: "parent" },
  });

  const state = applyCodexMessage(readyState, {
    method: "thread/tokenUsage/updated",
    params: {
      threadId: "parent",
      tokenUsage: {
        total: { totalTokens: 7, inputTokens: 3, outputTokens: 4 },
        subagents: [
          {
            id: "reader",
            name: "Reader",
            usage: { totalTokens: 5, inputTokens: 2, outputTokens: 3 },
          },
        ],
      },
    },
  });

  assert.equal(state.threads.parent.usage.totalTokens, 7);
  assert.equal(state.threads.reader.parentThreadId, "parent");
  assert.equal(state.threads.reader.name, "Reader");
  assert.equal(state.threads.reader.usage.totalTokens, 5);
});
