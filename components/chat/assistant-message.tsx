"use client";

export function AssistantMessage({ content }: { content: string }) {
  return (
    <div role="listitem" className="flex justify-start">
      <div className="max-w-[85%] rounded-2xl bg-surface px-4 py-2.5 text-[15px] leading-relaxed text-fg">
        {content}
      </div>
    </div>
  );
}
