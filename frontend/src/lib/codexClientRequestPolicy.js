export function createCodexClientRequestResponse(message) {
  const method = message.method;

  if (method === "item/commandExecution/requestApproval") {
    return { id: message.id, result: { decision: "decline" } };
  }

  if (method === "item/fileChange/requestApproval") {
    return { id: message.id, result: { decision: "decline" } };
  }

  if (method === "applyPatchApproval" || method === "execCommandApproval") {
    return { id: message.id, result: { decision: "denied" } };
  }

  if (method === "item/tool/requestUserInput") {
    return { id: message.id, result: { answers: {} } };
  }

  if (method === "item/tool/call") {
    return {
      id: message.id,
      result: {
        contentItems: [
          {
            type: "text",
            text: "The uniguri chat UI does not implement this app tool.",
          },
        ],
        success: false,
      },
    };
  }

  if (method === "mcpServer/elicitation/request") {
    return { id: message.id, result: { action: "cancel" } };
  }

  return {
    id: message.id,
    error: {
      code: -32601,
      message: `Unsupported client request: ${method}`,
    },
  };
}
