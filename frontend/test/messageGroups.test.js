import test from "node:test";
import assert from "node:assert/strict";
import { groupMessagesByMinute } from "../src/lib/messageGroups.js";

test("groupMessagesByMinute groups consecutive messages by role and minute", () => {
  const groups = groupMessagesByMinute([
    {
      id: "user-1",
      role: "user",
      content: "hello",
      createdAt: "2026-06-27T01:00:03.000Z",
    },
    {
      id: "user-2",
      role: "user",
      content: "again",
      createdAt: "2026-06-27T01:00:30.000Z",
    },
    {
      id: "assistant-1",
      role: "assistant",
      content: "hi",
      createdAt: "2026-06-27T01:00:40.000Z",
    },
  ]);

  assert.equal(groups.length, 2);
  assert.deepEqual(
    groups.map((group) => group.messages.map((message) => message.id)),
    [["user-1", "user-2"], ["assistant-1"]],
  );
});
