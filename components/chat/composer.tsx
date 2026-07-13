"use client";

import { useChatStore, sendMessage } from "@/lib/store";
import { type FormEvent, type KeyboardEvent, useCallback, useRef, useState } from "react";

export function Composer() {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const isStreaming = useChatStore((s) => s.isStreaming);
  const abortController = useChatStore((s) => s.abortController);
  const [text, setText] = useState("");
  const isEmpty = text.trim().length === 0;

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      const textarea = textRef.current;
      if (!textarea) return;
      const content = textarea.value.trim();
      if (!content) return;
      sendMessage(content);
      textarea.value = "";
      textarea.style.height = "auto";
      setText("");
    },
    [],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        (e.currentTarget.form as HTMLFormElement | null)?.requestSubmit();
      }
    },
    [],
  );

  // Auto-resize textarea
  const handleInput = useCallback(() => {
    const el = textRef.current;
    if (!el) return;
    setText(el.value);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, []);

  return (
    <footer className="sticky bottom-0 border-t border-line bg-surface px-4 py-4 md:px-6">
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex max-w-[820px] items-end gap-3"
      >
        <textarea
          ref={textRef}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          rows={1}
          placeholder="Ask about runbooks…"
          disabled={isStreaming}
          className="max-h-[200px] min-h-[44px] flex-1 resize-none rounded-xl border border-line bg-canvas px-4 py-2.5 text-[16px] leading-relaxed text-fg placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
          aria-label="Message input"
        />
        {isStreaming ? (
          <button
            type="button"
            onClick={() => abortController?.abort()}
            className="flex size-[44px] shrink-0 items-center justify-center rounded-xl bg-danger text-white transition-colors hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            aria-label="Stop streaming"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="size-5"
              aria-hidden="true"
            >
              <rect x="4" y="4" width="12" height="12" rx="2" />
            </svg>
          </button>
        ) : (
          <button
            type="submit"
            disabled={isEmpty}
            className="flex size-[44px] shrink-0 items-center justify-center rounded-xl bg-accent text-white transition-colors hover:bg-accent-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
            aria-label="Send message"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="size-5"
              aria-hidden="true"
            >
              <path d="M3.105 2.289a.75.75 0 00-.826.95l1.414 4.925A1.5 1.5 0 005.135 9.25h6.115a.75.75 0 010 1.5H5.135a1.5 1.5 0 00-1.442 1.086l-1.414 4.926a.75.75 0 00.826.95 28.896 28.896 0 0015.293-7.154.75.75 0 000-1.115A28.897 28.897 0 003.105 2.289z" />
            </svg>
          </button>
        )}
      </form>
    </footer>
  );
}
