import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { HighlightedText } from '@/components/ui/highlighted-text';
import { Input } from '@/components/ui/input';
import { paths } from '@/config/paths';
import { errorMessage } from '@/lib/api-client';
import { formatTimestamp } from '@/utils/format';
import { useGlobalSearch } from '../api/search-all';

export function GlobalSearch() {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const search = useGlobalSearch(query);

  function submit(event: FormEvent) {
    event.preventDefault();
    setQuery(draft.trim());
  }

  return (
    <Card title="Search all transcripts">
      <form role="search" onSubmit={submit} className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            type="search"
            aria-label="Search all transcripts"
            placeholder="Find a moment across all your shorts…"
            value={draft}
            maxLength={200}
            onChange={(event) => {
              setDraft(event.target.value);
              if (!event.target.value) setQuery('');
            }}
          />
        </div>
        <Button type="submit" disabled={!draft.trim()} isLoading={search.isFetching}>
          Search
        </Button>
      </form>

      {search.isError && (
        <div className="mt-3">
          <Alert>{errorMessage(search.error)}</Alert>
        </div>
      )}

      {query && search.isSuccess && (
        <div className="mt-4">
          {search.data.results.length === 0 ? (
            <p className="text-sm text-slate-500">No relevant moments found.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {search.data.results.map((hit) => (
                <li key={`${hit.videoId}-${hit.segmentIndex}`}>
                  <Link
                    to={paths.video.getHref(hit.videoId, { query, at: hit.startSeconds })}
                    className="block rounded-md px-2 py-2 hover:bg-slate-50"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="truncate font-medium text-slate-700">
                        {hit.videoName} · {formatTimestamp(hit.startSeconds)}
                      </span>
                      <span>{Math.round(hit.score * 100)}% match</span>
                    </div>
                    <p className="text-sm text-slate-800">
                      <HighlightedText text={hit.text} query={query} />
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
