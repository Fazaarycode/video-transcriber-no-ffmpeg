import { Link } from 'react-router';
import { paths } from '@/config/paths';

export function NotFoundRoute() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3">
      <h1 className="text-2xl font-bold">404 – Not found</h1>
      <Link to={paths.videos.getHref()} className="text-indigo-600 hover:underline">
        Back to your videos
      </Link>
    </div>
  );
}
