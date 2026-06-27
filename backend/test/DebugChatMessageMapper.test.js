import test from "node:test";
import assert from "node:assert/strict";
import { ClientMessageType } from "./support/DebugChatProtocol.js";
import { DebugChatMessageMapper } from "./support/DebugChatMessageMapper.js";

test("fromWebClient maps a trimmed user message", () => {
  const message = DebugChatMessageMapper.fromWebClient(
    JSON.stringify({
      type: ClientMessageType.UserMessage,
      content: "  hello  ",
    }),
  );

  assert.deepEqual(message, {
    type: ClientMessageType.UserMessage,
    content: "hello",
  });
});

test("fromWebClient returns unknown unsupported message types", () => {
  const message = DebugChatMessageMapper.fromWebClient(
    JSON.stringify({
      type: "client.ping",
    }),
  );

  assert.deepEqual(message, {
    type: "client.ping",
  });
});

test("fromWebClient rejects invalid JSON with a stable message", () => {
  assert.throws(
    () => DebugChatMessageMapper.fromWebClient("{"),
    /Client message must be valid JSON\./,
  );
});

test("fromWebClient rejects non-object payloads", () => {
  assert.throws(
    () => DebugChatMessageMapper.fromWebClient("[]"),
    /Client message must be an object\./,
  );
});

test("fromWebClient rejects blank user messages", () => {
  assert.throws(
    () =>
      DebugChatMessageMapper.fromWebClient(
        JSON.stringify({
          type: ClientMessageType.UserMessage,
          content: "   ",
        }),
      ),
    /Message content is required\./,
  );
});
