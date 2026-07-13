"use client";

import { Sidebar } from "@/components/chat/sidebar";
import { ChatPane } from "@/components/chat/chat-pane";

export function AppShell() {
  return (
    <div className="flex min-h-dvh w-full">
      {/* Sidebar — hidden on mobile by default, toggled via overlay */}
      <Sidebar />

      {/* Main chat pane */}
      <ChatPane />
    </div>
  );
}
