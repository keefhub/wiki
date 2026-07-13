"use client";

import { useEffect } from "react";
import { Sidebar } from "@/components/chat/sidebar";
import { ChatPane } from "@/components/chat/chat-pane";
import { useChatStore } from "@/lib/store";

export function AppShell() {
  // Fetch initial thread list on mount
  useEffect(() => {
    fetch("/api/threads")
      .then((res) => res.json())
      .then((data) => {
        useChatStore.getState().setThreads(data.threads);
      })
      .catch(console.error);
  }, []);

  return (
    <div className="flex min-h-dvh w-full">
      {/* Sidebar — hidden on mobile by default, toggled via overlay */}
      <Sidebar />

      {/* Main chat pane */}
      <ChatPane />
    </div>
  );
}
