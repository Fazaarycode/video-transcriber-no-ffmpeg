import { GlobalSearch } from '@/features/search/components/global-search';
import { VideoUpload } from '@/features/videos/components/video-upload';
import { VideosList } from '@/features/videos/components/videos-list';

export function VideosRoute() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <div className="space-y-6">
        <VideoUpload />
        <GlobalSearch />
      </div>
      <VideosList />
    </div>
  );
}
