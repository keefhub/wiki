"use client";

import { useChatStore, selectThread, type Thread } from "@/lib/store";
import { useEffect, useMemo } from "react";
import { MessageStream } from "@/components/chat/message-stream";
import { Composer } from "@/components/chat/composer";

export function ChatPane() {
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const threads = useChatStore((s) => s.threads);
  const messages = useChatStore((s) => s.messages);

  // Load messages when a thread is selected
  useEffect(() => {
    if (activeThreadId) {
      selectThread(activeThreadId);
    }
  }, [activeThreadId]);

  const thread = useMemo<Thread | undefined>(
    () => threads.find((t) => t.id === activeThreadId),
    [threads, activeThreadId],
  );

  return (
    <main
      aria-label="Active chat thread"
      className="flex flex-1 flex-col bg-canvas"
    >
      {/* Top bar */}
      <header className="flex items-center justify-between border-b border-line px-6 py-3">
        <h2 className="truncate text-base font-semibold text-fg">
          {thread?.title ?? "Runbook Assistant"}
        </h2>
      </header>

      {/* Message stream */}
      <MessageStream messages={messages} />

      {/* Composer */}
      <Composer />
    </main>
  );
}
