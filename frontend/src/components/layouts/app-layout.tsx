import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { paths } from '@/config/paths';
import { useLogout, useUser } from '@/lib/auth';

export function AppLayout({ children }: { children: ReactNode }) {
  const user = useUser();
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to={paths.videos.getHref()} className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <span aria-hidden>🎬</span> Shorts Transcriber
          </Link>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <span>
              Signed in as <strong className="text-slate-900">{user.data?.username}</strong>
            </span>
            <Button
              variant="secondary"
              size="sm"
              isLoading={logout.isPending}
              onClick={() => logout.mutate(undefined, { onSuccess: () => navigate(paths.login.getHref()) })}
            >
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
