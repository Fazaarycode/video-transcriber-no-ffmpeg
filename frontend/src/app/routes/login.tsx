import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Card } from '@/components/ui/card';
import { paths } from '@/config/paths';
import { LoginForm } from '@/features/auth/components/login-form';
import { useUser } from '@/lib/auth';

/** Only allow same-site relative redirects (prevents open-redirects via ?redirectTo=). */
function safeRedirect(target: string | null): string {
  return target && target.startsWith('/') && !target.startsWith('//') ? target : paths.videos.getHref();
}

export function LoginRoute() {
  const user = useUser();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = safeRedirect(searchParams.get('redirectTo'));

  if (user.data) return <Navigate to={redirectTo} replace />;

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-6 text-center text-2xl font-bold">🎬 Shorts Transcriber</h1>
        <Card title="Sign in">
          <LoginForm onSuccess={() => navigate(redirectTo, { replace: true })} />
        </Card>
      </div>
    </div>
  );
}
