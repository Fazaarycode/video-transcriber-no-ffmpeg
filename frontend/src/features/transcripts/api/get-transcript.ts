import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { SearchResponse, Transcript } from '@/types/api';

export function useTranscript(videoId: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['transcripts', videoId],
    queryFn: () => api.get<Transcript>(`/videos/${videoId}/transcript`),
    enabled,
    staleTime: Infinity, // transcripts never change once generated
  });
}

/** Semantic search inside one transcript. Disabled until there is a query. */
export function useTranscriptSearch(videoId: string, query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['transcripts', videoId, 'search', q],
    queryFn: () => api.get<SearchResponse>(`/videos/${videoId}/search`, { q, limit: 20 }),
    enabled: q.length > 0,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
}
