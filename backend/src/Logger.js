import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const LOG_TARGETS = Object.freeze({
  "session.opened": ["events", "threads"],
  "session.closed": ["events", "threads"],
  "thread.started": ["events", "threads"],
  "thread.status_changed": ["events", "threads"],
  "turn.started": ["events", "threads"],
  "turn.completed": ["events", "threads"],
  "turn.aborted": ["events", "threads"],
  "item.started": ["events", "threads"],
  "item.completed": ["events", "threads"],
  "token_usage.updated": ["events", "token-usage"],
  error: ["events", "threads", "errors"],
});

const LOG_FILE_PREFIX = Object.freeze({
  events: "events",
  threads: "threads",
  "token-usage": "token-usage",
  errors: "errors",
});

export class Logger {
  constructor({ logRoot = path.resolve(process.cwd(), "logs") } = {}) {
    this.logRoot = logRoot;
  }

  info(event, data = {}) {
    this.write("info", event, data);
  }

  error(event, data = {}) {
    this.write("error", event, data);
  }

  write(level, event, data) {
    const record = {
      level,
      event,
      time: getTokyoIsoString(),
      ...data,
    };

    console.log(JSON.stringify(record));
    this.writeRecordToFiles(this.normalizeFileRecord(record));
  }

  writeRecordToFiles(record) {
    const targets = LOG_TARGETS[record.event] || [];

    for (const target of targets) {
      this.appendJsonLine(target, record);
    }
  }

  normalizeFileRecord(record) {
    if (record.level === "error" && record.event !== "error") {
      return {
        ...record,
        event: "error",
        metadata: {
          ...(record.metadata || {}),
          originalEvent: record.event,
        },
      };
    }

    return record;
  }

  appendJsonLine(target, record) {
    try {
      const directory = path.join(this.logRoot, target);
      mkdirSync(directory, { recursive: true });
      appendFileSync(
        path.join(directory, `${LOG_FILE_PREFIX[target]}-${getTokyoDateKey()}.jsonl`),
        `${JSON.stringify(record)}\n`,
        "utf8",
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "log.write_failed",
          time: getTokyoIsoString(),
          target,
          error: error.message,
        }),
      );
    }
  }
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

function getTokyoIsoString(date = new Date()) {
  const tokyoTime = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return `${tokyoTime.toISOString().replace("Z", "")}+09:00`;
}
