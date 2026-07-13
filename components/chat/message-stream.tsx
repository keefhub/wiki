"use client";

import { useChatStore, sendMessage, type Message } from "@/lib/store";
import { UserMessage } from "@/components/chat/user-message";
import { AssistantMessage } from "@/components/chat/assistant-message";
import { useEffect, useRef, useState, useCallback } from "react";

const SUGGESTED_PROMPTS = [
  "How do I restart a service?",
  "What\u2019s the rollback procedure?",
  "How do I check logs?",
  "What\u2019s the deployment process?",
  "How do I investigate an outage?",
];

export function MessageStream({ messages }: { messages: Message[] }) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const isStreaming = useChatStore((s) => s.isStreaming);
  const sendError = useChatStore((s) => s.sendError);
  const [disconnected, setDisconnected] = useState(false);

  // Poll health endpoint
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch("/api/health");
        if (!res.ok) throw new Error("Unhealthy");
        const data = (await res.json()) as { status: string };
        if (!cancelled) setDisconnected(data.status !== "ok");
      } catch {
        if (!cancelled) setDisconnected(true);
      }
    };
    check();
    const interval = setInterval(check, 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleRetry = useCallback(() => {
    const userMsg = [...messages].reverse().find((m) => m.role === "user");
    if (userMsg) sendMessage(userMsg.content);
  }, [messages]);

  const handlePrompt = useCallback((prompt: string) => {
    sendMessage(prompt);
  }, []);

  // Whether we\u2019re waiting for the first token of a streaming response
  const isLoading =
    isStreaming &&
    messages.length > 0 &&
    messages[messages.length - 1]?.role === "assistant" &&
    messages[messages.length - 1].content === "";

  // ── Empty state ───────────────────────────────────────────
  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        {disconnected && (
          <div className="mb-4 w-full max-w-[820px] rounded-lg bg-danger/10 px-4 py-2 text-center text-sm text-danger">
            Unable to connect to the backend. Some features may be unavailable.
          </div>
        )}
        <div className="mx-auto max-w-[820px] text-center">
          <h2 className="text-xl font-semibold text-fg">
            Welcome to Runbook Assistant
          </h2>
          <p className="mt-2 text-muted">
            Ask questions about your runbooks and get instant answers.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => handlePrompt(prompt)}
                disabled={isStreaming}
                className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm text-fg transition-colors hover:bg-surface2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Active thread ─────────────────────────────────────────
  return (
    <div
      role="list"
      className="flex-1 overflow-y-auto px-4 py-6 md:px-6"
    >
      {/* Disconnected banner */}
      {disconnected && (
        <div className="mx-auto mb-4 max-w-[820px] rounded-lg bg-danger/10 px-4 py-2 text-center text-sm text-danger">
          Backend connection lost \u2013 responses may be unreliable.
        </div>
      )}

      <div className="mx-auto flex max-w-[820px] flex-col gap-5">
        {messages.map((msg, i) => {
          // Skip empty assistant messages (rendered as skeleton below)
          if (msg.role === "assistant" && msg.content === "") return null;
          return msg.role === "user" ? (
            <UserMessage key={msg.role + "-" + i} content={msg.content} />
          ) : (
            <AssistantMessage key={msg.role + "-" + i} content={msg.content} />
          );
        })}

        {/* Loading skeleton while waiting for first token */}
        {isLoading && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl bg-surface px-4 py-3">
              <div className="flex flex-col gap-2">
                <div className="h-4 w-48 animate-pulse rounded bg-muted/30" />
                <div className="h-4 w-36 animate-pulse rounded bg-muted/20" />
                <div className="h-4 w-56 animate-pulse rounded bg-muted/20" />
              </div>
            </div>
          </div>
        )}

        {/* Error state with retry */}
        {sendError && (
          <div className="flex justify-center">
            <div className="flex items-center gap-3 rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">
              <span>{sendError}</span>
              <button
                onClick={handleRetry}
                className="ml-2 rounded-md border border-danger/30 px-3 py-1 text-xs font-medium transition-colors hover:bg-danger/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}
