import React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { initialMessages } from "./lib/codexState.js";
import {
  formatMessageMinute,
  groupMessagesByMinute,
} from "./lib/messageGroups.js";
import { useCodexChatSession } from "./lib/useCodexChatSession.js";
import {
  buildThreadGraph,
  createThreadView,
  formatThreadSummary,
  formatTokenCount,
  getThreadFamily,
  normalizeUsage,
  parentThreadName,
  sortThreads,
  totalTokens,
} from "./lib/threadModel.js";

export default function App() {
  const {
    state,
    createNewThread,
    selectThread,
    stopTurn: stopActiveTurn,
    submitMessage: submitChatMessage,
  } = useCodexChatSession();
  const [input, setInput] = useState("");
  const bottomRef = useRef(null);

  const {
    messagesByThread,
    status,
    isSending,
    isCreatingThread,
    session,
    selectedThreadId,
    threads,
  } = state;

  const rootThreads = useMemo(
    () => sortThreads(threads).filter((thread) => !thread.parentThreadId),
    [threads],
  );

  const currentThread = useMemo(() => {
    const threadList = sortThreads(threads);
    const parent =
      threadList.find((thread) => thread.id === selectedThreadId) ||
      threadList.find((thread) => !thread.parentThreadId);
    return parent || createThreadView({ id: "pending", name: parentThreadName });
  }, [selectedThreadId, threads]);

  const currentThreadSet = useMemo(
    () => getThreadFamily(threads, currentThread.id),
    [currentThread.id, threads],
  );

  const usageRows = useMemo(() => {
    const threadList = sortThreads(currentThreadSet);
    const parent =
      threadList.find((thread) => thread.id === currentThread.id) ||
      currentThread;
    const subagents = threadList.filter((thread) => thread.parentThreadId);

    return {
      parent,
      subagents,
      all: threadList,
    };
  }, [currentThread, currentThreadSet]);

  const messages = messagesByThread[currentThread.id] || initialMessages;
  const messageGroups = useMemo(() => groupMessagesByMinute(messages), [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentThread.id, messages]);

  function submitMessage(event, overrideText = null) {
    event?.preventDefault();
    const text = (overrideText ?? input).trim();
    const targetThreadId = currentThread.id === "pending" ? null : currentThread.id;

    const didSubmit = submitChatMessage({
      content: text,
      threadId: targetThreadId,
    });

    if (didSubmit) {
      setInput("");
    }
  }

  function stopTurn() {
    const targetThreadId = currentThread.id === "pending" ? null : currentThread.id;

    stopActiveTurn(targetThreadId);
  }

  return (
    <main className="app-shell">
      <div className="workspace">
        <aside className="thread-list-panel" aria-label="Existing threads">
          <PanelHeader title="Threads" eyebrow="workspace" />
          <button
            className="new-thread-button"
            disabled={isCreatingThread || status !== "ready"}
            onClick={createNewThread}
            type="button"
          >
            {isCreatingThread ? "Creating..." : "New Thread"}
          </button>
          <ThreadList
            onSelect={(threadId) =>
              selectThread(threadId)
            }
            selectedThreadId={currentThread.id}
            threads={rootThreads}
          />
        </aside>

        <section className="chat-panel" aria-label="Codex chat">
          <header className="topbar">
            <div>
              <p className="eyebrow">codex app-server</p>
              <h1>Codex Chat</h1>
              <p className="meta-line">
                {currentThread.name} / {session?.model || "starting"} / {session?.cwd || "proxy to ws://127.0.0.1:4500"}
              </p>
            </div>
            <span className={`status status-${status}`}>{status}</span>
          </header>

          <div className="message-list">
            {messageGroups.map((group) => (
              <article className={`message message-${group.role}`} key={group.id}>
                <div className="message-meta">
                  <div className="message-role">{getMessageSpeaker(group.role)}</div>
                  <time dateTime={group.createdAt}>{group.displayTime}</time>
                </div>
                <div className="message-bubble">
                  {group.messages.map((message) => (
                    <p key={message.id}>{message.content}</p>
                  ))}
                </div>
              </article>
            ))}
            {isSending && (
              <article className="message message-assistant message-thinking">
                <div className="message-meta">
                  <div className="message-role">{getMessageSpeaker("assistant")}</div>
                  <time dateTime={new Date().toISOString()}>{formatMessageMinute(new Date().toISOString())}</time>
                </div>
                <div className="message-bubble">
                  <p>Running turn...</p>
                </div>
              </article>
            )}
            <div ref={bottomRef} />
          </div>

          <form className="composer" onSubmit={submitMessage}>
            <textarea
              aria-label="Message"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  submitMessage(event);
                }
              }}
              placeholder={`Message ${currentThread.name}...`}
              rows={1}
              value={input}
            />
            <button
              className="send-button"
              disabled={!input.trim() || isSending || status !== "ready" || currentThread.id === "pending"}
              type="submit"
            >
              Send
            </button>
            <button
              className="stop-button"
              disabled={!isSending || status !== "ready" || currentThread.id === "pending"}
              onClick={stopTurn}
              type="button"
            >
              Stop
            </button>
          </form>
        </section>

        <aside className="agent-panel" aria-label="Current thread status with sub-agent activity">
          <PanelHeader title="Thread Monitor" eyebrow="current thread" value={formatThreadSummary(usageRows)} />
          <ThreadGraph threads={usageRows.all} parentThreadId={usageRows.parent.id} />
          <ParentActivity thread={usageRows.parent} />
        </aside>

        <aside className="token-panel" aria-label="Token usage">
          <PanelHeader title="Tokens" eyebrow="usage" value={formatTokenCount(totalTokens(usageRows))} />
          <TokenUsageRow label={usageRows.parent.name} usage={usageRows.parent.usage} tone="parent" />
          {usageRows.subagents.map((thread) => (
            <TokenUsageRow label={thread.name} usage={thread.usage} key={thread.id} />
          ))}
        </aside>
      </div>
    </main>
  );
}

function getMessageSpeaker(role) {
  if (role === "user") {
    return "USER";
  }

  if (role === "assistant") {
    return parentThreadName.toUpperCase();
  }

  return role.toUpperCase();
}

function PanelHeader({ eyebrow, title, value }) {
  return (
    <div className="panel-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      {value ? <strong>{value}</strong> : null}
    </div>
  );
}

function ThreadList({ onSelect, selectedThreadId, threads }) {
  if (threads.length === 0) {
    return <p className="empty-state">No parent threads yet.</p>;
  }

  return (
    <div className="thread-list">
      {threads.map((thread) => (
        <button
          className={`thread-list-item ${thread.id === selectedThreadId ? "thread-list-item-active" : ""}`}
          key={thread.id}
          onClick={() => onSelect(thread.id)}
          type="button"
        >
          <span>
            <strong>{thread.name}</strong>
            <code title={thread.id}>parent</code>
          </span>
          <em>{thread.status}</em>
        </button>
      ))}
    </div>
  );
}

function ThreadGraph({ threads, parentThreadId }) {
  const graph = buildThreadGraph(threads, parentThreadId);

  if (graph.nodes.length === 0) {
    return (
      <section className="thread-graph thread-graph-empty" aria-label="Thread call graph">
        <p className="empty-state">Waiting for Codex to start a parent thread.</p>
      </section>
    );
  }

  return (
    <section className="thread-graph" aria-label="Thread call graph">
      <div className="thread-graph-canvas" style={{ width: graph.width, height: graph.height }}>
        <svg
          aria-hidden="true"
          className="thread-graph-lines"
          viewBox={`0 0 ${graph.width} ${graph.height}`}
        >
          {graph.edges.map((edge) => (
            <path
              d={`M ${edge.from.x} ${edge.from.y} C ${edge.from.x + 42} ${edge.from.y}, ${edge.to.x - 42} ${edge.to.y}, ${edge.to.x} ${edge.to.y}`}
              key={`${edge.from.id}-${edge.to.id}`}
            />
          ))}
        </svg>
        <div className="thread-graph-nodes">
          {graph.nodes.map((node) => (
            <article
              className={`thread-node ${node.isParent ? "thread-node-parent" : ""}`}
              key={node.id}
              style={{ left: node.x, top: node.y }}
            >
              <div className="thread-node-main">
                <strong>{node.name}</strong>
                <span>{node.status}</span>
              </div>
              <code title={node.id}>{node.isParent ? "parent" : "sub-agent"}</code>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function ParentActivity({ thread }) {
  const entries = thread.entries || [];

  return (
    <section className="parent-activity" aria-label="Parent agent activity">
      <div className="section-title">
        <span>Parent Work</span>
        <strong>{thread.status}</strong>
      </div>
      <div className="agent-log">
        {entries.length > 0 ? (
          entries.slice(-8).map((entry) => (
            <div className={`agent-event agent-event-${entry.kind}`} key={entry.id}>
              <div>{entry.title}</div>
              <p>{entry.text || "..."}</p>
            </div>
          ))
        ) : (
          <p className="empty-state">Parent activity will appear here as the turn runs.</p>
        )}
      </div>
    </section>
  );
}

function TokenUsageRow({ label, usage, tone = "subagent" }) {
  const normalized = normalizeUsage(usage);

  return (
    <article className={`token-row token-row-${tone}`}>
      <div className="token-row-main">
        <span className="agent-name">{label}</span>
        <strong>{formatTokenCount(normalized.totalTokens)}</strong>
      </div>
      <div className="token-breakdown">
        <span>in {formatTokenCount(normalized.inputTokens)}</span>
        <span>cached {formatTokenCount(normalized.cachedInputTokens)}</span>
        <span>out {formatTokenCount(normalized.outputTokens)}</span>
        <span>reason {formatTokenCount(normalized.reasoningOutputTokens)}</span>
      </div>
    </article>
  );
}
