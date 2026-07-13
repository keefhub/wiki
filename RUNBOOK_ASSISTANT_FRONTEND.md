# Runbook Assistant Frontend Spec

Reading this as: a conversational runbook web app for technical operators, with a calm warm-productivity language, leaning toward a familiar ChatGPT and Claude style chat shell built in Next.js with Tailwind.

## Dial Settings

- DESIGN_VARIANCE: 6
- MOTION_INTENSITY: 4
- VISUAL_DENSITY: 5

Reasoning:

- The app should feel familiar and practical, not experimental.
- Motion should support readability and feedback, not become visual noise.
- Information density should support multi-turn troubleshooting and runbook context.

## Product Goal

Build a chat-first runbook assistant interface where users can:

- Start and continue operational conversations.
- Browse conversation history in a persistent side panel.
- Switch threads quickly while retaining context per thread.
- Read and compose messages in a focused, low-friction workspace.

## UX Direction

### Core Experience

- Two-pane layout:
  - Left: conversation history, search, new chat action.
  - Right: active chat thread with messages and composer.
- Familiar AI assistant ergonomics:
  - Sticky composer at bottom.
  - Scrollable message stream in the center.
  - Distinct user and assistant message styles.
- Warm but modern visual tone:
  - Warmer neutrals than ChatGPT.
  - More contrast and structure than Claude.
  - Clear identity without novelty gimmicks.

### Theme Lock

- Single coherent warm-neutral theme system with light and dark variants.
- No section-level theme inversion.
- Accent color is consistent across nav, actions, focus rings, and highlights.

## Color System

Use CSS variables as semantic tokens. This keeps brand and theme changes cheap.

### Light Tokens

- --bg: #f7f4ee
- --panel: #efeae2
- --surface: #fffdf9
- --surface-2: #f4efe7
- --text: #221d18
- --text-muted: #63574d
- --border: #d8cec2
- --accent: #2f6f5f
- --accent-strong: #24594d
- --focus: #2f6f5f
- --danger: #b5473d

### Dark Tokens

- --bg: #1c1815
- --panel: #26211d
- --surface: #2d2723
- --surface-2: #362f2a
- --text: #f3ece3
- --text-muted: #c5b6a6
- --border: #4b4038
- --accent: #67b8a2
- --accent-strong: #8fd1c0
- --focus: #8fd1c0
- --danger: #ef8f84

Color notes:

- Warm-neutral base supports long reading sessions.
- Teal accent gives differentiation from Claude while remaining calm.
- Contrast target: WCAG AA minimum for all interactive text.

## Typography

- Primary: Geist (via next/font).
- Mono: Geist Mono for timestamps, run IDs, code snippets, and metadata.

Type scale:

- App title: 20-24px, semibold.
- Sidebar section labels: 11-12px uppercase tracking, used sparingly.
- Chat message body: 15-16px, line-height 1.6.
- Composer input: 16px on mobile and desktop.

## Layout Blueprint

## 1) App Shell

- Root container: min-h-[100dvh].
- Grid columns:
  - Desktop: 280px sidebar + fluid chat pane.
  - Tablet: collapsible 72px icon rail + fluid pane.
  - Mobile: drawer sidebar, chat full width.

## 2) Sidebar (History)

Structure:

- Header with product name and New Chat button.
- Optional search field for thread titles.
- Grouped history list:
  - Today
  - Yesterday
  - Previous 7 days
  - Older

History item pattern:

- Title (single line, ellipsis).
- Optional preview line.
- Active state with accent-left bar and subtle surface tint.
- Context menu on hover/focus: Rename, Pin, Delete.

## 3) Chat Pane

Top bar:

- Thread title.
- Optional model selector.
- Thread actions: clear, export, pin.

Message stream:

- Max readable width: 820px.
- Centered within pane with generous horizontal gutters.
- Vertical rhythm: 16-24px between turns.

Message styles:

- User message:
  - Right-aligned bubble.
  - Accent-tinted surface.
  - Strong text contrast.
- Assistant message:
  - Left-aligned block.
  - Neutral surface.
  - Supports markdown, code blocks, and checklists.

Runbook extras in assistant messages:

- Structured callouts:
  - Action
  - Validation
  - Risk
  - Rollback
- Inline chips for environment and severity.

## 4) Composer

Sticky footer composer:

- Multiline textarea with 6-8 line max height.
- Left controls: attachment, runbook picker.
- Right controls: send and stop.

Behavior:

- Enter sends.
- Shift+Enter inserts newline.
- Disabled send when input is empty.
- Local draft persistence per thread.

## Interaction and Motion

Motion principles:

- Use motion only for orientation and feedback.
- Keep durations short: 120-220ms.
- Ease curve: cubic-bezier(0.16, 1, 0.3, 1).

Recommended animations:

- Sidebar item hover and active transitions.
- Message fade-up on append.
- Drawer slide on mobile.
- Composer focus ring transition.

Reduced motion:

- Respect prefers-reduced-motion.
- Disable enter animations and use instant state changes.

## States

Required states for production:

- Empty thread:
  - Warm welcome message.
  - 3-5 suggested prompts as chips.
- Loading:
  - Skeleton lines that match final message geometry.
- Streaming:
  - Token-by-token text reveal with optional stop action.
- Error:
  - Inline error block with Retry.
- Disconnected:
  - Persistent banner with reconnect guidance.

## Accessibility

- Full keyboard support:
  - Tab navigation for history and composer actions.
  - Arrow key support in history list.
- Visible focus for all controls.
- Correct landmarks:
  - aside for history.
  - main for active thread.
  - form for composer.
- Proper labeling:
  - aria-label on icon-only buttons.
  - role=list and role=listitem for history and messages where applicable.
- Contrast checks for light and dark themes before ship.

## Responsive Rules

Desktop (>= 1024px):

- Full sidebar visible.
- Message max width 820px.

Tablet (768px-1023px):

- Collapsed sidebar rail or temporary overlay.
- Keep composer and top bar fixed.

Mobile (< 768px):

- Sidebar becomes slide-in drawer.
- Message width nearly full with 12-16px side padding.
- Composer pinned with safe-area padding.

## Recommended File Structure (Next.js App Router)

- app/layout.tsx
- app/page.tsx
- app/globals.css
- components/chat/app-shell.tsx
- components/chat/sidebar-history.tsx
- components/chat/chat-header.tsx
- components/chat/message-list.tsx
- components/chat/message-item.tsx
- components/chat/composer.tsx
- components/chat/state-empty.tsx
- components/chat/state-error.tsx

## Suggested Implementation Notes

- Keep data fetching and thread bootstrap in Server Components.
- Isolate interactive chat UI in a client leaf component.
- Use optimistic UI for user message append.
- Persist thread metadata in local storage for fast restore.
- Virtualize message list if threads can exceed a few hundred turns.

## Acceptance Criteria

- Layout visually matches expected two-pane AI chat pattern.
- Sidebar history is always reachable and clearly active-thread aware.
- Theme feels warm and distinct from Claude while staying professional.
- Chat remains fast and readable across desktop and mobile.
- Light and dark modes pass contrast checks.
- Empty, loading, streaming, and error states are implemented.

## Optional Phase 2 Enhancements

- Command palette for thread jump.
- Pinned runbooks and saved prompt snippets.
- Inline run execution status blocks.
- Thread tags for incident, maintenance, and postmortem contexts.
