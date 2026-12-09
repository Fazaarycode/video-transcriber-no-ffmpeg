import { splitHighlights } from '@/utils/highlight';

export function HighlightedText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitHighlights(text, query).map((part, i) =>
        part.match ? (
          <mark key={i} className="rounded bg-yellow-200 px-0.5 text-slate-900">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}
