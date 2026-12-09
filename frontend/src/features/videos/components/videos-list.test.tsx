import { describe, expect, it, vi } from 'vitest';
import { buildVideo, db } from '@/testing/mocks/db';
import { renderWithProviders, screen, waitFor, within } from '@/testing/test-utils';
import { VideosList } from './videos-list';

describe('VideosList', () => {
  it('shows an empty state', async () => {
    renderWithProviders(<VideosList />);
    expect(await screen.findByText(/No videos yet/)).toBeInTheDocument();
  });

  it('lists videos with their status', async () => {
    db.videos.push(
      buildVideo({ originalName: 'a.mp4', status: 'pending' }),
      buildVideo({ originalName: 'b.mp4', status: 'transcribing' }),
      buildVideo({ originalName: 'c.mp4', status: 'ready' }),
      buildVideo({ originalName: 'd.mp4', status: 'failed', errorMessage: 'Gemini quota exceeded' }),
    );
    renderWithProviders(<VideosList />);

    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(within(rows[0]!).getByText('Pending')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Transcribing')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Ready')).toBeInTheDocument();
    expect(within(rows[2]!).getByRole('link', { name: 'View transcript' })).toBeInTheDocument();
    expect(within(rows[3]!).getByText('Failed')).toBeInTheDocument();
    expect(within(rows[3]!).getByText('Gemini quota exceeded')).toBeInTheDocument();
  });

  it('retries a failed video', async () => {
    db.videos.push(buildVideo({ originalName: 'd.mp4', status: 'failed', errorMessage: 'boom' }));
    const { user } = renderWithProviders(<VideosList />);

    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Pending')).toBeInTheDocument();
  });

  it('deletes a video after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    db.videos.push(buildVideo({ originalName: 'gone.mp4' }));
    const { user } = renderWithProviders(<VideosList />);

    await user.click(await screen.findByRole('button', { name: 'Delete gone.mp4' }));
    await waitFor(() => expect(screen.queryByText('gone.mp4')).not.toBeInTheDocument());
    expect(db.videos).toHaveLength(0);
  });
});
