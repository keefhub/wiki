import { create } from "zustand";

export type Thread = {
  id: string;
  title: string;
  lastMessage: string;
  updatedAt: string;
};
export type Message = { role: "user" | "assistant"; content: string };

type ChatState = {
  threads: Thread[];
  activeThreadId: string | null;
  messages: Message[];
  isStreaming: boolean;
  syncStatus: "idle" | "syncing" | "error";
  sidebarOpen: boolean;
  setThreads: (threads: Thread[]) => void;
  setActiveThread: (id: string | null) => void;
  setMessages: (messages: Message[]) => void;
  appendMessage: (message: Message) => void;
  setStreaming: (value: boolean) => void;
  setSyncStatus: (value: ChatState["syncStatus"]) => void;
  setSidebarOpen: (open: boolean) => void;
};

export const useChatStore = create<ChatState>((set) => ({
  threads: [],
  activeThreadId: null,
  messages: [],
  isStreaming: false,
  syncStatus: "idle",
  sidebarOpen: false,
  setThreads: (threads) => set({ threads }),
  setActiveThread: (id) => set({ activeThreadId: id }),
  setMessages: (messages) => set({ messages }),
  appendMessage: (message) =>
    set((s) => ({ messages: [...s.messages, message] })),
  setStreaming: (value) => set({ isStreaming: value }),
  setSyncStatus: (value) => set({ syncStatus: value }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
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

export async function sendMessage(_content: string) {
  console.log("sendMessage: not yet implemented", _content);
}

export async function triggerSync() {
  console.log("triggerSync: not yet implemented");
}
