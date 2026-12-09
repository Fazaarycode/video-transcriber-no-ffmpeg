import { useEffect, useMemo, useRef } from 'react';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { HighlightedText } from '@/components/ui/highlighted-text';
import { Spinner } from '@/components/ui/spinner';
import { errorMessage } from '@/lib/api-client';
import type { SearchHit } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatTimestamp } from '@/utils/format';
import { useTranscript, useTranscriptSearch } from '../api/get-transcript';
import { SearchForm } from './transcript-search-form';

export type TranscriptViewProps = {
  videoId: string;
  query: string;
  onQueryChange: (query: string) => void;
  /** Current playback position, used to highlight the segment being spoken. */
  currentTime?: number;
  onSeek?: (seconds: number) => void;
};

export function TranscriptView({ videoId, query, onQueryChange, currentTime = -1, onSeek }: TranscriptViewProps) {
  const transcript = useTranscript(videoId);
  const search = useTranscriptSearch(videoId, query);
  const segmentRefs = useRef(new Map<number, HTMLElement>());

  const hits = useMemo(() => {
    const byIndex = new Map<number, SearchHit>();
    if (query.trim()) for (const hit of search.data?.results ?? []) byIndex.set(hit.segmentIndex, hit);
    return byIndex;
  }, [search.data, query]);

  // Bring the best match into view when new results arrive.
  const bestHit = query.trim() ? search.data?.results[0] : undefined;
  useEffect(() => {
    if (bestHit) segmentRefs.current.get(bestHit.segmentIndex)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [bestHit]);

  if (transcript.isPending) {
    return (
      <Card title="Transcript">
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      </Card>
    );
  }
  if (transcript.isError) {
    return (
      <Card title="Transcript">
        <Alert>{errorMessage(transcript.error)}</Alert>
      </Card>
    );
  }

  const { segments, summary, language } = transcript.data;
  const results = search.data?.results ?? [];

  return (
    <Card
      title="Transcript"
      actions={
        <span className="text-xs text-slate-500">
          {language?.toUpperCase()} · {segments.length} segments
        </span>
      }
    >
      {summary && <p className="mb-4 rounded-md bg-slate-50 p-3 text-sm text-slate-700 italic">{summary}</p>}

      <SearchForm initialQuery={query} isSearching={search.isFetching} onSearch={onQueryChange} />

      {query.trim() && search.isSuccess && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
          <span className="text-slate-600">
            {results.length === 0
              ? `No relevant moments for “${query}”.`
              : `${results.length} relevant moment${results.length === 1 ? '' : 's'}:`}
          </span>
          {results.map((hit) => (
            <button
              key={hit.segmentIndex}
              type="button"
              onClick={() => onSeek?.(hit.startSeconds)}
              className="rounded-full bg-yellow-100 px-2 py-0.5 font-mono text-xs text-yellow-900 hover:bg-yellow-200"
            >
              {formatTimestamp(hit.startSeconds)} · {Math.round(hit.score * 100)}%
            </button>
          ))}
        </div>
      )}
      {search.isError && (
        <div className="mt-3">
          <Alert>{errorMessage(search.error)}</Alert>
        </div>
      )}

      {segments.length === 0 ? (
        <p className="mt-6 text-center text-sm text-slate-500">No speech was detected in this video.</p>
      ) : (
        <ol className="mt-4 max-h-[60vh] space-y-1 overflow-y-auto pr-1">
          {segments.map((segment) => {
            const hit = hits.get(segment.index);
            const isActive = currentTime >= segment.startSeconds && currentTime < segment.endSeconds;
            return (
              <li
                key={segment.index}
                ref={(element) => {
                  if (element) segmentRefs.current.set(segment.index, element);
                  else segmentRefs.current.delete(segment.index);
                }}
                data-testid={`segment-${segment.index}`}
                data-match={hit ? 'true' : undefined}
              >
                <button
                  type="button"
                  onClick={() => onSeek?.(segment.startSeconds)}
                  className={cn(
                    'flex w-full gap-3 rounded-md border-l-4 px-3 py-2 text-left text-sm transition-colors',
                    hit ? 'bg-yellow-50 hover:bg-yellow-100' : 'hover:bg-slate-50',
                    isActive ? 'border-indigo-500' : hit ? 'border-yellow-400' : 'border-transparent',
                  )}
                >
                  <span className="shrink-0 pt-0.5 font-mono text-xs text-slate-400">
                    {formatTimestamp(segment.startSeconds)}
                  </span>
                  <span className="flex-1 text-slate-800">
                    <HighlightedText text={segment.text} query={hit ? query : ''} />
                  </span>
                  {hit && (
                    <span
                      className="shrink-0 self-start rounded bg-yellow-200 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-900"
                      title={`Semantic similarity ${hit.semanticScore.toFixed(2)}${hit.keywordMatch ? ' + keyword match' : ''}`}
                    >
                      {Math.round(hit.score * 100)}% match
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
