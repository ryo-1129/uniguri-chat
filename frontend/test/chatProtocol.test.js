import test from "node:test";
import assert from "node:assert/strict";
import { createThreadStartRequest } from "../src/lib/chatProtocol.js";

test("createThreadStartRequest uses defaults and supports config overrides", () => {
  const request = createThreadStartRequest(7, {
    cwd: "C:\\repo",
    approvalPolicy: "on-request",
    sandbox: "read-only",
    serviceName: "test-service",
    baseInstructions: "Test instructions",
  });

  assert.deepEqual(request, {
    id: 7,
    method: "thread/start",
    params: {
      cwd: "C:\\repo",
      approvalPolicy: "on-request",
      sandbox: "read-only",
      ephemeral: true,
      serviceName: "test-service",
      baseInstructions: "Test instructions",
    },
  });
});
