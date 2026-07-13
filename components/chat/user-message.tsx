"use client";

export function UserMessage({ content }: { content: string }) {
  return (
    <div role="listitem" className="flex justify-end">
      <div className="max-w-[75%] rounded-2xl bg-accent/10 px-4 py-2.5 text-[15px] leading-relaxed text-fg">
        {content}
      </div>
    </div>
  );
}
