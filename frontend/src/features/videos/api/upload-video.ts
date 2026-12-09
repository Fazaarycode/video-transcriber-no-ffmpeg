import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import type { Video } from '@/types/api';
import { videosQueryKey } from './get-videos';

export function uploadVideo(file: File, onProgress?: (fraction: number) => void): Promise<Video> {
  const form = new FormData();
  form.append('file', file);
  return api.upload<Video>('/videos', form, onProgress);
}

export function useUploadVideo() {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);

  const mutation = useMutation({
    mutationFn: (file: File) => {
      setProgress(0);
      return uploadVideo(file, setProgress);
    },
    onSuccess: (video) => {
      queryClient.setQueryData<Video[]>(videosQueryKey, (videos = []) => [video, ...videos]);
      void queryClient.invalidateQueries({ queryKey: videosQueryKey, exact: true });
    },
  });

  return { ...mutation, progress };
}
