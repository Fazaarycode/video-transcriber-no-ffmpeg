import type { VideoStatus } from '@/types/api';
import { cn } from '@/utils/cn';

const STATUS_STYLES: Record<VideoStatus, { label: string; className: string; pulse?: boolean }> = {
  pending: { label: 'Pending', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  transcribing: { label: 'Transcribing', className: 'bg-sky-50 text-sky-700 ring-sky-200', pulse: true },
  ready: { label: 'Ready', className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  failed: { label: 'Failed', className: 'bg-red-50 text-red-700 ring-red-200' },
};

export function StatusBadge({ status }: { status: VideoStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        style.className,
      )}
    >
      <span
        aria-hidden
        className={cn('h-1.5 w-1.5 rounded-full bg-current', style.pulse && 'animate-pulse')}
      />
      {style.label}
    </span>
  );
}
