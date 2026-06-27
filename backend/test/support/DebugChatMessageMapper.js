import { ClientMessageType } from "./DebugChatProtocol.js";

function decodeRawMessage(rawMessage) {
  return Buffer.isBuffer(rawMessage)
    ? rawMessage.toString("utf8")
    : String(rawMessage);
}

function requireObject(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Client message must be an object.");
  }
}

function parseClientMessage(rawMessage) {
  const text = decodeRawMessage(rawMessage);

  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Client message must be valid JSON.");
  }
}

export class DebugChatMessageMapper {
  static fromWebClient(rawMessage) {
    const data = parseClientMessage(rawMessage);
    requireObject(data);

    if (data.type === ClientMessageType.UserMessage) {
      if (typeof data.content !== "string" || !data.content.trim()) {
        throw new Error("Message content is required.");
      }

      return {
        type: data.type,
        content: data.content.trim(),
      };
    }

    return {
      type: data.type || "unknown",
    };
  }

  static toWebClient(message) {
    return message;
  }
}
