export const defaultCodexSessionConfig = Object.freeze({
  cwd: "C:\\Users\\ryosh\\uniguri_chat",
  approvalPolicy: "never",
  sandbox: "workspace-write",
  serviceName: "uniguri-chat",
  baseInstructions: [
    "You are Codex running inside the uniguri chat UI.",
    "When a task benefits from collaborators, spawn as many sub-agents as are useful and keep their outputs concise.",
    "When using sub-agents, give each one a short human-readable display name and make their roles and call relationships clear so the UI can show the parent and sub-agent activity.",
  ].join("\n"),
});

export function createCodexSessionConfig(overrides = {}) {
  return {
    ...defaultCodexSessionConfig,
    ...overrides,
  };
}
