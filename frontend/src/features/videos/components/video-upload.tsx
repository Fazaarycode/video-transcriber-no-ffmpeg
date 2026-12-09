import { useRef, useState, type DragEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { UPLOAD_RULES } from '@/config/constants';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/utils/cn';
import { formatBytes } from '@/utils/format';
import { useUploadVideo } from '../api/upload-video';
import { readVideoDuration, validateDuration, validateVideoFile } from '../utils/validate-video-file';

export type VideoUploadProps = {
  /** Injectable for tests (jsdom cannot decode video). */
  getDuration?: (file: File) => Promise<number | null>;
};

export function VideoUpload({ getDuration = readVideoDuration }: VideoUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const upload = useUploadVideo();

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setClientError(null);
    upload.reset();

    const basic = validateVideoFile(file);
    if (!basic.ok) return setClientError(basic.reason);
    const duration = validateDuration(await getDuration(file));
    if (!duration.ok) return setClientError(duration.reason);

    upload.mutate(file);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setIsDragging(false);
    void handleFile(event.dataTransfer.files[0]);
  }

  const error = clientError ?? (upload.isError ? errorMessage(upload.error) : null);

  return (
    <Card title="Upload a short">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors',
          isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300',
        )}
      >
        <p className="text-sm text-slate-600">
          Drag & drop an <strong>MP4</strong> or <strong>MOV</strong> file here, up to{' '}
          {UPLOAD_RULES.maxDurationSeconds} seconds ({formatBytes(UPLOAD_RULES.maxSizeBytes)} max).
        </p>
        <Button onClick={() => inputRef.current?.click()} isLoading={upload.isPending}>
          {upload.isPending ? 'Uploading…' : 'Choose video'}
        </Button>
        <input
          ref={inputRef}
          type="file"
          aria-label="Video file"
          accept={[...UPLOAD_RULES.acceptedExtensions, ...UPLOAD_RULES.acceptedMimeTypes].join(',')}
          className="hidden"
          onChange={(event) => {
            void handleFile(event.target.files?.[0]);
            event.target.value = ''; // allow re-selecting the same file
          }}
        />

        {upload.isPending && (
          <div className="w-full max-w-sm">
            <div
              role="progressbar"
              aria-valuenow={Math.round(upload.progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 overflow-hidden rounded-full bg-slate-200"
            >
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${Math.round(upload.progress * 100)}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">{Math.round(upload.progress * 100)}%</p>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-2">
        {error && <Alert>{error}</Alert>}
        {upload.isSuccess && (
          <Alert tone="info">
            Uploaded <strong>{upload.data.originalName}</strong>. Transcription will start shortly.
          </Alert>
        )}
      </div>
    </Card>
  );
}
