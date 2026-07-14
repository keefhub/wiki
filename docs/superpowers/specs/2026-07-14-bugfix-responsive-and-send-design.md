# Bugfix: Auto-Create Thread on Send, Responsive Sidebar, Ollama Timeout

**Date:** 2026-07-14
**Status:** Draft
**Scope:** Bug fixes only — no new features

## Overview

Three bugs discovered in the POC that block basic usability and responsiveness:

1. **Send does nothing without a thread** — `sendMessage()` silently exits when `activeThreadId` is null, so typing a message and pressing Enter does nothing.
2. **Sidebar not responsive** — hardcoded 280px on all `md+` screens, no collapse toggle, no tablet icon-rail per the frontend spec.
3. **Ollama streaming times out on cold start** — `streamCompletion` uses a 10-second fetch timeout which isn't enough for a cold Mistral model.

## Fix 1: Auto-Create Thread on Send

### Current Behavior

`lib/store.ts` `sendMessage()`:

```ts
export async function sendMessage(content: string) {
  const { activeThreadId } = useChatStore.getState();
  if (!activeThreadId) return; // ← silently exits, nothing happens
  // ...
}
```

### Root Cause

When the app loads, `activeThreadId` is null. The composer is always visible and lets the user type. Hitting Enter (or clicking a suggested prompt chip) calls `sendMessage()` which immediately returns without sending a request. No error is shown to the user.

### Fix

Modify `sendMessage()` to auto-create a thread when `activeThreadId` is null:

```ts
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
  // ... rest of existing logic
}
```

This reuses the existing `createThread()` function which POSTs to `/api/threads` and refetches the thread list.

### Files Changed

- `lib/store.ts` — modify `sendMessage()` only

### Error Handling

If thread creation fails (network error, server down), show `"Failed to create conversation"` in the sendError state (already rendered by existing error UI).

---

## Fix 2: Responsive Sidebar

### Current Behavior

`components/chat/sidebar.tsx` renders a sidebar that is:

- `hidden` on mobile (`<md`), shown as a fixed-position drawer when `sidebarOpen` is true
- Always `w-[280px] shrink-0` on `md+` — never collapsible

The frontend spec (`RUNBOOK_ASSISTANT_FRONTEND.md`) specifies:

- Desktop: 280px sidebar + fluid chat pane
- **Tablet: collapsible 72px icon rail** + fluid pane
- Mobile: drawer sidebar, chat full width

### Fix

Add a collapse toggle that shrinks the sidebar to an icon-only rail:

**State:** Add `sidebarCollapsed: boolean` to the Zustand store. Default to `true` on screens `< lg` so tablet users get the icon rail by default.

**Toggle button:** A chevron button at the bottom of the sidebar, visible on `md+` screens, toggles `sidebarCollapsed`.

**Collapsed rail (~56px wide):**

- New Chat icon button
- Sync icon button (with spinner state)
- Vertical list of thread icons (first letter of title)
- Active thread highlighted

**Expanded (280px):** Current full sidebar layout unchanged.

**Mobile (`<md`):** Unchanged — existing drawer overlay behavior with hamburger toggle.

**Transition:** 200ms slide transition on the sidebar width.

### Files Changed

- `lib/store.ts` — add `sidebarCollapsed` state + setter
- `components/chat/sidebar.tsx` — dual render (expanded vs collapsed), toggle button
- `components/chat/app-shell.tsx` — minor: sidebar width is now dynamic

---

## Fix 3: Ollama Streaming Timeout

### Current Behavior

`lib/ollama.ts` `streamCompletion()`:

```ts
const response = await fetch(`${config.ollamaBaseUrl}/api/generate`, {
  // ...
  signal: AbortSignal.timeout(10000), // ← 10 seconds
});
```

### Root Cause

When the Mistral model is cold (not loaded in GPU memory), Ollama can take 15-30 seconds to load the model and produce the first token. The 10-second `AbortSignal.timeout` on the fetch kills the connection before any response arrives. The `/api/chat` route catches the error and sends an error token, but the real fix is giving Ollama enough time.

### Fix

Change the timeout from `10000` (10s) to `60000` (60s). This is conservative enough for cold starts while still catching a genuinely dead Ollama instance within a reasonable window.

The fetch itself returns as soon as Ollama accepts the streaming request (before generation starts), so 60s is only a guard against Ollama being completely unresponsive — not a limit on generation time.

### Files Changed

- `lib/ollama.ts` — change `AbortSignal.timeout(10000)` to `AbortSignal.timeout(60000)`

---

## Testing

- **Fix 1:** Load app fresh, type message, press Enter → new thread appears in sidebar, message sends. Click suggested prompt chip with no active thread → same behavior.
- **Fix 2:** Resize between mobile, tablet, and desktop. Toggle collapse button. Icon rail shows on tablet by default.
- **Fix 3:** Stop Ollama, restart it (cold model), send a message → streaming starts within 60s, no timeout error.
