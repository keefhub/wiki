"use client";

import { type Message } from "@/lib/store";
import { UserMessage } from "@/components/chat/user-message";
import { AssistantMessage } from "@/components/chat/assistant-message";
import { useEffect, useRef } from "react";

export function MessageStream({ messages }: { messages: Message[] }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <div className="mx-auto max-w-[820px] text-center">
          <h2 className="text-xl font-semibold text-fg">
            Welcome to Runbook Assistant
          </h2>
          <p className="mt-2 text-muted">
            Start a new conversation or select an existing thread from the
            sidebar.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="list"
      className="flex-1 overflow-y-auto px-4 py-6 md:px-6"
    >
      <div className="mx-auto flex max-w-[820px] flex-col gap-5">
        {messages.map((msg, i) =>
          msg.role === "user" ? (
            <UserMessage key={msg.role + "-" + i} content={msg.content} />
          ) : (
            <AssistantMessage key={msg.role + "-" + i} content={msg.content} />
          ),
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
