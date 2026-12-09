import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { TranscriptView } from '@/features/transcripts/components/transcript-view';
import { useVideo, useVideoStatusPolling } from '@/features/videos/api/get-video';
import { StatusBadge } from '@/features/videos/components/status-badge';
import { VideoPlayer } from '@/features/videos/components/video-player';
import { errorMessage } from '@/lib/api-client';
import type { Video } from '@/types/api';
import { formatBytes, formatDateTime, formatTimestamp } from '@/utils/format';

const STATUS_MESSAGES: Record<Exclude<Video['status'], 'ready'>, string> = {
  pending: 'Queued for transcription. This page updates automatically.',
  transcribing: 'Gemini is transcribing this video… This page updates automatically.',
  failed: 'Transcription failed. You can retry it from your video list.',
};

/** Composes the videos and transcripts features: player on the left, searchable transcript on the right. */
export function VideoRoute() {
  const { videoId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') ?? '';
  const startAt = Number(searchParams.get('t')) || undefined;

  const video = useVideo(videoId);
  useVideoStatusPolling(video.data);

  const playerRef = useRef<HTMLVideoElement>(null);
  const [currentTime, setCurrentTime] = useState(-1);

  function seek(seconds: number) {
    const player = playerRef.current;
    if (!player) return;
    player.currentTime = seconds;
    void player.play().catch(() => undefined);
  }

  function setQuery(next: string) {
    setSearchParams(next ? { q: next } : {}, { replace: true });
  }

  if (video.isPending) {
    return (
      <div className="flex justify-center py-16">
        <Spinner size="lg" />
      </div>
    );
  }
  if (video.isError) return <Alert>{errorMessage(video.error)}</Alert>;

  const data = video.data;
  return (
    <div className="space-y-4">
      <Link to={paths.videos.getHref()} className="text-sm text-indigo-600 hover:underline">
        ← All videos
      </Link>
      <div className="grid gap-6 md:grid-cols-[minmax(0,320px)_1fr]">
        <div className="space-y-3">
          <VideoPlayer ref={playerRef} video={data} startAt={startAt} onTimeUpdate={setCurrentTime} />
          <div className="space-y-1">
            <h1 className="truncate text-lg font-semibold" title={data.originalName}>
              {data.originalName}
            </h1>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <StatusBadge status={data.status} />
              <span>
                {formatTimestamp(data.durationSeconds)} · {formatBytes(data.sizeBytes)}
              </span>
            </div>
            <p className="text-xs text-slate-500">Uploaded {formatDateTime(data.createdAt)}</p>
          </div>
        </div>

        {data.status === 'ready' ? (
          <TranscriptView
            videoId={data.id}
            query={query}
            onQueryChange={setQuery}
            currentTime={currentTime}
            onSeek={seek}
          />
        ) : (
          <Card title="Transcript">
            <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-slate-600">
              {data.status !== 'failed' && <Spinner />}
              <p>{STATUS_MESSAGES[data.status]}</p>
              {data.errorMessage && <Alert>{data.errorMessage}</Alert>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
