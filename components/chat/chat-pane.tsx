"use client";

import { useChatStore, selectThread, type Thread } from "@/lib/store";
import { useEffect, useMemo, useRef } from "react";
import { MessageStream } from "@/components/chat/message-stream";
import { Composer } from "@/components/chat/composer";

export function ChatPane() {
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const threads = useChatStore((s) => s.threads);
  const messages = useChatStore((s) => s.messages);
  const setSidebarOpen = useChatStore((s) => s.setSidebarOpen);

  // Load messages when a thread is selected
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeThreadId && activeThreadId !== loadedRef.current) {
      loadedRef.current = activeThreadId;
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
      <header className="flex items-center justify-between border-b border-line px-4 py-3 md:px-6">
        <div className="flex items-center gap-3">
          {/* Mobile hamburger */}
          <button
            onClick={() => setSidebarOpen(true)}
            className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus md:hidden"
            aria-label="Open sidebar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="size-5"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M2 4.75A.75.75 0 012.75 4h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 4.75zm0 10.5a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75zM2 10a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 10z"
                clipRule="evenodd"
              />
            </svg>
          </button>
          <h2 className="truncate text-base font-semibold text-fg">
            {thread?.title ?? "Runbook Assistant"}
          </h2>
        </div>
      </header>

      {/* Message stream */}
      <MessageStream messages={messages} />

      {/* Composer */}
      <Composer />
    </main>
  );
}
