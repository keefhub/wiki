"use client";

import { useChatStore, createThread, triggerSync, type Thread } from "@/lib/store";
import { useCallback, useMemo } from "react";

/* ── Helpers ─────────────────────────────────────────────── */

function groupKey(dateStr: string): string {
  const now = new Date();
  const then = new Date(dateStr);
  const diffMs = now.getTime() - then.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays <= 7) return "Previous 7 days";
  return "Older";
}

const GROUP_ORDER = ["Today", "Yesterday", "Previous 7 days", "Older"];

/* ── Component ───────────────────────────────────────────── */

export function Sidebar() {
  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const selectThread = useChatStore((s) => s.setActiveThread);
  const sidebarOpen = useChatStore((s) => s.sidebarOpen);
  const setSidebarOpen = useChatStore((s) => s.setSidebarOpen);
  const sidebarCollapsed = useChatStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useChatStore((s) => s.setSidebarCollapsed);
  const syncStatus = useChatStore((s) => s.syncStatus);

  const grouped = useMemo(() => {
    const map: Record<string, Thread[]> = {};
    for (const t of threads) {
      const k = groupKey(t.updatedAt);
      (map[k] ??= []).push(t);
    }
    // Ensure groups appear in order even when empty
    for (const k of GROUP_ORDER) if (!map[k]) map[k] = [];
    return map;
  }, [threads]);

  const handleNewChat = useCallback(async () => {
    const id = await createThread();
    if (id) selectThread(id);
  }, [selectThread]);

  const handleSelect = useCallback(
    (id: string) => {
      selectThread(id);
    },
    [selectThread],
  );

  return (
    <>
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        aria-label="Conversation history"
        className={`shrink-0 border-r border-line bg-panel transition-all duration-200 md:flex md:flex-col ${
          sidebarOpen
            ? "fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col"
            : "hidden"
        } ${
          !sidebarOpen && sidebarCollapsed
            ? "md:flex md:w-[56px]"
            : ""
        } ${
          !sidebarOpen && !sidebarCollapsed
            ? "md:flex md:w-[280px]"
            : ""
        }`}
      >
        {/* Header */}
        {sidebarCollapsed && !sidebarOpen ? (
          /* ── Collapsed icon rail ────────────────────────── */
          <div className="flex flex-col items-center gap-1 px-2 pt-3">
            {/* New Chat */}
            <button
              onClick={handleNewChat}
              className="flex size-10 items-center justify-center rounded-lg bg-accent text-white transition-colors hover:bg-accent-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="New chat"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-5" aria-hidden="true">
                <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
              </svg>
            </button>

            {/* Sync */}
            <button
              onClick={triggerSync}
              disabled={syncStatus === "syncing"}
              className="flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface2 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="Sync knowledge base"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className={`size-5 ${syncStatus === "syncing" ? "animate-spin" : ""}`} aria-hidden="true">
                <path fillRule="evenodd" d="M15.312 11.424a5.5 5.5 0 01-9.201 2.466l-.312-.311h2.433a.75.75 0 000-1.5H3.989a.75.75 0 00-.75.75v4.242a.75.75 0 001.5 0v-2.43l.31.31a7 7 0 0011.712-3.138.75.75 0 00-1.449-.39zm1.23-3.723a.75.75 0 00.219-.53V2.929a.75.75 0 00-1.5 0V5.36l-.31-.31A7 7 0 003.239 8.188a.75.75 0 101.448.389A5.5 5.5 0 0113.89 6.11l.311.31h-2.432a.75.75 0 000 1.5h4.243a.75.75 0 00.53-.219z" clipRule="evenodd" />
              </svg>
            </button>

            {/* Divider */}
            <div className="my-2 h-px w-8 bg-line" />

            {/* Thread icons */}
            <nav className="flex flex-1 flex-col items-center gap-1 overflow-y-auto" aria-label="Threads">
              {threads.map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleSelect(t.id)}
                  className={`flex size-10 items-center justify-center rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                    t.id === activeThreadId
                      ? "bg-surface2 text-accent ring-1 ring-accent/30"
                      : "text-muted hover:bg-surface2 hover:text-fg"
                  }`}
                  title={t.title}
                  aria-label={t.title}
                >
                  {t.title.charAt(0).toUpperCase()}
                </button>
              ))}
            </nav>

            {/* Expand button */}
            <button
              onClick={() => setSidebarCollapsed(false)}
              className="mb-3 flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="Expand sidebar"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
                <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        ) : (
          /* ── Expanded sidebar ───────────────────────────── */
          <>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h1 className="text-lg font-semibold text-fg">Runbook Assistant</h1>
          {/* Mobile close button */}
          <button
            onClick={() => setSidebarOpen(false)}
            className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus md:hidden"
            aria-label="Close sidebar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="size-5"
              aria-hidden="true"
            >
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

      {/* New Chat button */}
      <div className="px-3 pt-3 pb-2">
        <button
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="size-4"
            aria-hidden="true"
          >
            <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
          </svg>
          New Chat
        </button>
      </div>

      {/* Sync button */}
      <div className="px-3 pb-2">
        <button
          onClick={triggerSync}
          disabled={syncStatus === "syncing"}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-sm transition-colors hover:bg-surface2 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label="Sync knowledge base"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`size-4 ${syncStatus === "syncing" ? "animate-spin" : ""}`}
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M15.312 11.424a5.5 5.5 0 01-9.201 2.466l-.312-.311h2.433a.75.75 0 000-1.5H3.989a.75.75 0 00-.75.75v4.242a.75.75 0 001.5 0v-2.43l.31.31a7 7 0 0011.712-3.138.75.75 0 00-1.449-.39zm1.23-3.723a.75.75 0 00.219-.53V2.929a.75.75 0 00-1.5 0V5.36l-.31-.31A7 7 0 003.239 8.188a.75.75 0 101.448.389A5.5 5.5 0 0113.89 6.11l.311.31h-2.432a.75.75 0 000 1.5h4.243a.75.75 0 00.53-.219z"
              clipRule="evenodd"
            />
          </svg>
          {syncStatus === "syncing"
            ? "Syncing\u2026"
            : syncStatus === "complete"
              ? "Synced \u2713"
              : syncStatus === "error"
                ? "Sync failed"
                : "Sync"}
        </button>
      </div>

      {/* Thread list */}
      <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label="Threads">
        {GROUP_ORDER.map((group) => {
          const items = grouped[group];
          if (!items || items.length === 0) return null;
          return (
            <div key={group} className="mt-4 first:mt-0">
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted">
                {group}
              </p>
              <ul role="list" className="space-y-0.5">
                {items.map((t) => (
                  <li key={t.id}>
                    <button
                      onClick={() => handleSelect(t.id)}
                      className={`w-full rounded-lg px-2 py-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                        t.id === activeThreadId
                          ? "border-l-[3px] border-accent bg-surface2 text-fg"
                          : "text-fg hover:bg-surface2"
                      }`}
                    >
                      <p className="truncate text-sm font-medium">{t.title}</p>
                      {t.lastMessage && (
                        <p className="truncate text-xs text-muted">
                          {t.lastMessage}
                        </p>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        {/* Empty state */}
        {threads.length === 0 && (
          <p className="px-2 pt-8 text-center text-sm text-muted">
            No conversations yet.
          </p>
        )}
      </nav>

      {/* Collapse toggle (desktop) */}
      <div className="hidden border-t border-line px-3 py-2 md:flex">
        <button
          onClick={() => setSidebarCollapsed(true)}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label="Collapse sidebar"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
            <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
          </svg>
          Collapse
        </button>
      </div>
          </>
        )}
    </aside>
    </>
  );
}
