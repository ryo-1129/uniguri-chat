import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Logger } from "../src/Logger.js";

test("writes classified jsonl logs under Tokyo date file names", () => {
  const logRoot = mkdtempSync(path.join(tmpdir(), "uniguri-logs-"));
  const originalLog = console.log;
  console.log = () => {};

  try {
    const logger = new Logger({ logRoot });
    logger.info("turn.started", {
      sessionId: "session-1",
      threadId: "thread-1",
      turnId: "turn-1",
    });

    const dateKey = getTokyoDateKey();
    const eventsRecord = readJsonLine(
      path.join(logRoot, "events", `events-${dateKey}.jsonl`),
    );
    const threadsRecord = readJsonLine(
      path.join(logRoot, "threads", `threads-${dateKey}.jsonl`),
    );

    assert.equal(eventsRecord.event, "turn.started");
    assert.equal(eventsRecord.sessionId, "session-1");
    assert.match(eventsRecord.time, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+09:00$/);
    assert.equal(threadsRecord.event, "turn.started");
    assert.equal(threadsRecord.turnId, "turn-1");
  } finally {
    console.log = originalLog;
    rmSync(logRoot, { recursive: true, force: true });
  }
});

test("duplicates error-level records to the error log as event error", () => {
  const logRoot = mkdtempSync(path.join(tmpdir(), "uniguri-logs-"));
  const originalLog = console.log;
  console.log = () => {};

  try {
    const logger = new Logger({ logRoot });
    logger.error("codex_proxy.upstream_error", {
      sessionId: "session-1",
      error: "connection refused",
    });

    const dateKey = getTokyoDateKey();
    const errorRecord = readJsonLine(
      path.join(logRoot, "errors", `errors-${dateKey}.jsonl`),
    );

    assert.equal(errorRecord.event, "error");
    assert.equal(errorRecord.metadata.originalEvent, "codex_proxy.upstream_error");
    assert.equal(errorRecord.error, "connection refused");
  } finally {
    console.log = originalLog;
    rmSync(logRoot, { recursive: true, force: true });
  }
});

function readJsonLine(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8").trim().split("\n").at(-1));
}

function getTokyoDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${values.year}-${values.month}-${values.day}`;
}
