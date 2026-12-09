import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

const tones = {
  error: 'bg-red-50 text-red-700 ring-red-200',
  info: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
};

export function Alert({ tone = 'error', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('rounded-md px-3 py-2 text-sm ring-1', tones[tone])}>
      {children}
    </div>
  );
}
