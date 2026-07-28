import { create } from "zustand";

export type Thread = {
  id: string;
  title: string;
  lastMessage: string;
  updatedAt: string;
};
export type Message = { id: string; role: "user" | "assistant"; content: string };

type ChatState = {
  threads: Thread[];
  activeThreadId: string | null;
  messages: Message[];
  isStreaming: boolean;
  abortController: AbortController | null;
  syncStatus: "idle" | "syncing" | "complete" | "error";
  sendError: string | null;
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  setThreads: (threads: Thread[]) => void;
  setActiveThread: (id: string | null) => void;
  setMessages: (messages: Message[]) => void;
  appendMessage: (message: Message) => void;
  setStreaming: (value: boolean) => void;
  setAbortController: (ctrl: AbortController | null) => void;
  setSyncStatus: (value: ChatState["syncStatus"]) => void;
  setSendError: (error: string | null) => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
};

export const useChatStore = create<ChatState>((set) => ({
  threads: [],
  activeThreadId: null,
  messages: [],
  isStreaming: false,
  abortController: null,
  syncStatus: "idle",
  sendError: null,
  sidebarOpen: false,
  sidebarCollapsed: false,
  setThreads: (threads) => set({ threads }),
  setActiveThread: (id) => set({ activeThreadId: id }),
  setMessages: (messages) => set({ messages }),
  appendMessage: (message) =>
    set((s) => ({ messages: [...s.messages, message] })),
  setStreaming: (value) => set({ isStreaming: value }),
  setAbortController: (ctrl) => set({ abortController: ctrl }),
  setSyncStatus: (value) => set({ syncStatus: value }),
  setSendError: (error) => set({ sendError: error }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
}));

// ── Data-fetching actions ──────────────────────────────────────────

export async function createThread() {
  try {
    const res = await fetch("/api/threads", { method: "POST" });
    if (!res.ok) throw new Error("Failed to create thread");
    const { id } = (await res.json()) as { id: string };
    // Refetch thread list so the sidebar picks up the new thread
    const listRes = await fetch("/api/threads");
    if (listRes.ok) {
      const data = (await listRes.json()) as { threads: Thread[] };
      useChatStore.getState().setThreads(data.threads);
    }
    return id;
  } catch (err) {
    console.error("createThread:", err);
    return null;
  }
}

export async function selectThread(id: string) {
  useChatStore.getState().setActiveThread(id);
  useChatStore.getState().setMessages([]);
  try {
    const res = await fetch(`/api/threads/${id}`);
    if (!res.ok) throw new Error("Failed to fetch thread");
    const data = (await res.json()) as { messages: Message[] };
    useChatStore.getState().setMessages(data.messages);
  } catch (err) {
    console.error("selectThread:", err);
  }
}

export async function sendMessage(content: string) {
  let { activeThreadId } = useChatStore.getState();
  if (!activeThreadId) {
    const id = await createThread();
    if (!id) {
      useChatStore.getState().setSendError("Failed to create conversation");
      return;
    }
    useChatStore.getState().setActiveThread(id);
    activeThreadId = id;
  }

  // Append user message immediately
  useChatStore.getState().appendMessage({ id: crypto.randomUUID(), role: "user", content });
  useChatStore.getState().setSendError(null);
  useChatStore.getState().setStreaming(true);
  useChatStore.getState().appendMessage({ id: crypto.randomUUID(), role: "assistant", content: "" });

  const abortController = new AbortController();
  useChatStore.getState().setAbortController(abortController);

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: activeThreadId, content }),
      signal: abortController.signal,
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(
        (body as { error?: string }).error ?? `Chat request failed (${res.status})`,
      );
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let buffer = "";
    let streamDone = false;

    while (!streamDone) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const payload = line.slice(6);

        if (payload === "[DONE]") { streamDone = true; break; }

        let parsed: { token?: string; error?: string };
        try {
          parsed = JSON.parse(payload) as { token?: string; error?: string };
        } catch {
          continue; // skip malformed lines
        }

        if (parsed.error) {
          throw new Error(parsed.error);
        }

        if (parsed.token) {
          const state = useChatStore.getState();
          const msgs = state.messages;
          const last = msgs[msgs.length - 1];
          if (last?.role === "assistant") {
            const updated = { ...last, content: last.content + parsed.token };
            state.setMessages([...msgs.slice(0, -1), updated]);
          }
        }
      }
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      const state = useChatStore.getState();
      const msgs = state.messages;
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant" && last.content === "") {
        state.setMessages(msgs.slice(0, -1));
      }
    } else {
      const msg = err instanceof Error ? err.message : "Unknown error";
      useChatStore.getState().setSendError(msg);
      // Remove the empty assistant message we added
      const state = useChatStore.getState();
      const msgs = state.messages;
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant" && last.content === "") {
        state.setMessages(msgs.slice(0, -1));
      }
    }
  } finally {
    useChatStore.getState().setStreaming(false);
    useChatStore.getState().setAbortController(null);
  }
}

export async function triggerSync() {
  const store = useChatStore.getState();
  store.setSyncStatus("syncing");

  try {
    const res = await fetch("/api/sync", { method: "POST" });
    if (!res.ok) {
      if (res.status === 409) throw new Error("Sync already in progress");
      throw new Error(`Sync failed (${res.status})`);
    }
    store.setSyncStatus("complete");

    // Briefly show success, then reset
    setTimeout(() => {
      useChatStore.getState().setSyncStatus("idle");
    }, 2000);
  } catch (err) {
    console.error("triggerSync:", err);
    useChatStore.getState().setSyncStatus("error");
  }
}
