import { Button } from '@/components/ui/button';

export function MainErrorFallback() {
  return (
    <div role="alert" className="flex h-screen flex-col items-center justify-center gap-4 text-center">
      <h2 className="text-lg font-semibold">Oops, something went wrong.</h2>
      <Button onClick={() => window.location.assign(window.location.origin)}>Refresh</Button>
    </div>
  );
}
