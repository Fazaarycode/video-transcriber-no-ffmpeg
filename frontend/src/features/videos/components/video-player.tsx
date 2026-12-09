import type { Ref } from 'react';
import type { Video } from '@/types/api';

type VideoPlayerProps = {
  video: Video;
  ref?: Ref<HTMLVideoElement>;
  /** Initial playback position in seconds (e.g. when arriving from a search result). */
  startAt?: number;
  onTimeUpdate?: (seconds: number) => void;
};

/** Plays the video through the API, which redirects to a short-lived signed R2 URL. */
export function VideoPlayer({ video, ref, startAt, onTimeUpdate }: VideoPlayerProps) {
  return (
    <video
      ref={ref}
      src={video.mediaUrl}
      controls
      playsInline
      preload="metadata"
      onLoadedMetadata={(event) => {
        if (startAt) event.currentTarget.currentTime = startAt;
      }}
      onTimeUpdate={(event) => onTimeUpdate?.(event.currentTarget.currentTime)}
      className="aspect-[9/16] max-h-[70vh] w-full rounded-xl bg-black object-contain"
    />
  );
}
