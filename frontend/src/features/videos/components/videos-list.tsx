import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { paths } from '@/config/paths';
import { errorMessage } from '@/lib/api-client';
import { formatBytes, formatDateTime, formatTimestamp } from '@/utils/format';
import { useVideos } from '../api/get-videos';
import { useDeleteVideo, useRetryVideo } from '../api/manage-video';
import { StatusBadge } from './status-badge';

export function VideosList() {
  const videos = useVideos();
  const remove = useDeleteVideo();
  const retry = useRetryVideo();

  return (
    <Card title="Your shorts" actions={videos.isFetching && <Spinner size="sm" />}>
      {videos.isPending ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : videos.isError ? (
        <Alert>{errorMessage(videos.error)}</Alert>
      ) : videos.data.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">No videos yet. Upload your first short above.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {videos.data.map((video) => (
            <li key={video.id} className="flex flex-wrap items-center gap-4 py-3">
              <div className="min-w-0 flex-1">
                <Link
                  to={paths.video.getHref(video.id)}
                  className="block truncate font-medium text-slate-900 hover:text-indigo-600"
                >
                  {video.originalName}
                </Link>
                <p className="text-xs text-slate-500">
                  {formatTimestamp(video.durationSeconds)} · {formatBytes(video.sizeBytes)} ·{' '}
                  {formatDateTime(video.createdAt)}
                </p>
                {video.status === 'failed' && video.errorMessage && (
                  <p className="mt-1 truncate text-xs text-red-600" title={video.errorMessage}>
                    {video.errorMessage}
                  </p>
                )}
              </div>
              <StatusBadge status={video.status} />
              <div className="flex gap-2">
                {video.status === 'ready' && (
                  <Link
                    to={paths.video.getHref(video.id)}
                    className="rounded-md bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    View transcript
                  </Link>
                )}
                {video.status === 'failed' && (
                  <Button size="sm" variant="secondary" onClick={() => retry.mutate(video.id)}>
                    Retry
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  aria-label={`Delete ${video.originalName}`}
                  isLoading={remove.isPending && remove.variables === video.id}
                  onClick={() => {
                    if (window.confirm(`Delete "${video.originalName}"?`)) remove.mutate(video.id);
                  }}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
