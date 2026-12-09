import { queryOptions, useQuery } from '@tanstack/react-query';
import { STATUS_POLL_INTERVAL_MS } from '@/config/constants';
import { api } from '@/lib/api-client';
import type { Video, VideoStatus } from '@/types/api';

export const IN_PROGRESS_STATUSES: VideoStatus[] = ['pending', 'transcribing'];

export const isInProgress = (status: VideoStatus) => IN_PROGRESS_STATUSES.includes(status);

export const videosQueryKey = ['videos'] as const;

export const getVideos = () => api.get<{ items: Video[] }>('/videos').then((data) => data.items);

export const videosQueryOptions = () =>
  queryOptions({
    queryKey: videosQueryKey,
    queryFn: getVideos,
    // Keep polling while anything is still being processed; stop once everything settles.
    refetchInterval: (query) =>
      query.state.data?.some((video) => isInProgress(video.status)) ? STATUS_POLL_INTERVAL_MS : false,
  });

export function useVideos() {
  return useQuery(videosQueryOptions());
}
