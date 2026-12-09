import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { Video } from '@/types/api';
import { videosQueryKey } from './get-videos';

export function useDeleteVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (videoId: string) => api.delete(`/videos/${videoId}`),
    onSuccess: (_result, videoId) => {
      queryClient.setQueryData<Video[]>(videosQueryKey, (videos) => videos?.filter((v) => v.id !== videoId));
      queryClient.removeQueries({ queryKey: ['videos', videoId] });
    },
  });
}

export function useRetryVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (videoId: string) => api.post<Video>(`/videos/${videoId}/retry`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: videosQueryKey }),
  });
}
