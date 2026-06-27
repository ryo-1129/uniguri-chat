import test from "node:test";
import assert from "node:assert/strict";
import { ServerMessageType } from "./support/DebugChatProtocol.js";
import { DebugChatSessionManager } from "./support/DebugChatSessionManager.js";

const silentLogger = {
  info() {},
  error() {},
};

test("openSession reuses an existing session", () => {
  const manager = new DebugChatSessionManager({
    codexClient: createCodexClient([]),
    logger: silentLogger,
  });

  const first = manager.openSession("session-1");
  const second = manager.openSession("session-1");

  assert.equal(first, second);
  assert.equal(first.id, "session-1");
});

test("sendUserMessage stores history and streams assistant events", async () => {
  const manager = new DebugChatSessionManager({
    codexClient: createCodexClient(["hello", " world"]),
    logger: silentLogger,
  });
  const session = manager.openSession("session-1");

  const events = [];
  for await (const event of manager.sendUserMessage({
    session,
    content: "Inspect this",
  })) {
    events.push(event);
  }

  assert.equal(events.length, 5);
  assert.equal(events[0].type, ServerMessageType.TokenUsage);
  assert.equal(events[0].usage.parent.inputTokens, 3);
  assert.equal(events[1].type, ServerMessageType.AssistantDelta);
  assert.equal(events[1].delta, "hello");
  assert.equal(events[2].type, ServerMessageType.AssistantDelta);
  assert.equal(events[2].delta, " world");
  assert.equal(events[3].type, ServerMessageType.TokenUsage);
  assert.equal(events[3].usage.parent.totalTokens, 7);
  assert.deepEqual(events[4], {
    type: ServerMessageType.AssistantDone,
    messageId: events[1].messageId,
  });

  assert.equal(session.messages.length, 2);
  assert.equal(session.messages[0].role, "user");
  assert.equal(session.messages[0].content, "Inspect this");
  assert.equal(session.messages[1].role, "assistant");
  assert.equal(session.messages[1].content, "hello world");
});

test("sendUserMessage aggregates subagent token usage events", async () => {
  const manager = new DebugChatSessionManager({
    codexClient: {
      async *sendMessage() {
        yield {
          type: "token_usage",
          agentRole: "subagent",
          agentId: "reader",
          agentName: "Reader",
          inputTokens: 10,
          cachedTokens: 4,
          outputTokens: 5,
        };
        yield {
          type: "token_usage",
          agentRole: "subagent",
          agentId: "reader",
          agentName: "Reader",
          inputTokens: 3,
          cachedTokens: 1,
          outputTokens: 2,
        };
      },
    },
    logger: silentLogger,
  });
  const session = manager.openSession("session-1");

  const events = [];
  for await (const event of manager.sendUserMessage({
    session,
    content: "Inspect this",
  })) {
    events.push(event);
  }

  const usageEvents = events.filter(
    (event) => event.type === ServerMessageType.TokenUsage,
  );
  const finalUsage = usageEvents.at(-1).usage;

  assert.deepEqual(finalUsage.subagents, [
    {
      id: "reader",
      name: "Reader",
      inputTokens: 13,
      cachedTokens: 5,
      outputTokens: 7,
      totalTokens: 20,
    },
  ]);
});

function createCodexClient(chunks) {
  return {
    async *sendMessage() {
      for (const chunk of chunks) {
        yield {
          type: "delta",
          content: chunk,
        };
      }
    },
  };
}
