import { describe, expect, it } from 'vitest';
import { db } from '@/testing/mocks/db';
import { fireEvent, renderWithProviders, screen } from '@/testing/test-utils';
import { VideoUpload } from './video-upload';

const mp4 = (name = 'short.mp4') => new File(['fake-video-bytes'], name, { type: 'video/mp4' });

describe('VideoUpload', () => {
  it('uploads a valid short and confirms it was queued', async () => {
    const { user } = renderWithProviders(<VideoUpload getDuration={async () => 30} />);

    await user.upload(screen.getByLabelText('Video file'), mp4());

    expect(await screen.findByText(/Transcription will start shortly/)).toBeInTheDocument();
    expect(db.videos[0]).toMatchObject({ originalName: 'short.mp4', status: 'pending' });
  });

  it('rejects videos longer than 90 seconds before uploading', async () => {
    const { user } = renderWithProviders(<VideoUpload getDuration={async () => 120} />);

    await user.upload(screen.getByLabelText('Video file'), mp4());

    expect(await screen.findByRole('alert')).toHaveTextContent(/90 seconds or less/);
    expect(db.videos).toHaveLength(0);
  });

  it('rejects unsupported formats', async () => {
    renderWithProviders(<VideoUpload getDuration={async () => 10} />);

    // The `accept` attribute is only a hint (drag & drop ignores it), so the component must validate.
    fireEvent.change(screen.getByLabelText('Video file'), {
      target: { files: [new File(['x'], 'clip.avi', { type: 'video/x-msvideo' })] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/Only .mp4 and .mov/);
  });
});
