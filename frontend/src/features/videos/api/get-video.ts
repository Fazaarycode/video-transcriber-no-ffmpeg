import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { STATUS_POLL_INTERVAL_MS } from '@/config/constants';
import { api } from '@/lib/api-client';
import type { Video, VideoStatusResponse } from '@/types/api';
import { isInProgress, videosQueryKey } from './get-videos';

export const videoQueryKey = (videoId: string) => ['videos', videoId] as const;

export function useVideo(videoId: string) {
  return useQuery({
    queryKey: videoQueryKey(videoId),
    queryFn: () => api.get<Video>(`/videos/${videoId}`),
  });
}

/**
 * Polls the lightweight status endpoint while the video is being processed.
 * When the status changes, the full video (and the list) are refetched.
 */
export function useVideoStatusPolling(video: Video | undefined) {
  const queryClient = useQueryClient();
  const enabled = !!video && isInProgress(video.status);

  const status = useQuery({
    queryKey: ['videos', video?.id, 'status'],
    queryFn: () => api.get<VideoStatusResponse>(`/videos/${video!.id}/status`),
    enabled,
    refetchInterval: enabled ? STATUS_POLL_INTERVAL_MS : false,
  });

  const latest = status.data?.status;
  useEffect(() => {
    if (video && latest && latest !== video.status) {
      void queryClient.invalidateQueries({ queryKey: videoQueryKey(video.id), exact: true });
      void queryClient.invalidateQueries({ queryKey: videosQueryKey, exact: true });
    }
  }, [latest, video, queryClient]);
}
