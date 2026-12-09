import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { SearchResponse } from '@/types/api';

/** Semantic search across every ready transcript of the current user. */
export function useGlobalSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['search', q],
    queryFn: () => api.get<SearchResponse>('/search', { q, limit: 10 }),
    enabled: q.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}
