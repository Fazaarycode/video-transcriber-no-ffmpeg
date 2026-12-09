import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { seedReadyVideo } from '@/testing/mocks/db';
import { renderWithProviders, screen, within } from '@/testing/test-utils';
import { TranscriptView } from './transcript-view';

function Harness({ videoId, onSeek }: { videoId: string; onSeek?: (s: number) => void }) {
  const [query, setQuery] = useState('');
  return <TranscriptView videoId={videoId} query={query} onQueryChange={setQuery} onSeek={onSeek} />;
}

describe('TranscriptView', () => {
  it('renders the AI summary and timestamped segments', async () => {
    const video = seedReadyVideo();
    renderWithProviders(<Harness videoId={video.id} />);

    expect(await screen.findByText(/A hiker reviews a coffee shop/)).toBeInTheDocument();
    expect(screen.getByTestId('segment-1')).toHaveTextContent('0:03Today we are hiking up the mountain trail.');
  });

  it('highlights semantically matching segments and the matching words', async () => {
    const video = seedReadyVideo();
    const { user } = renderWithProviders(<Harness videoId={video.id} />);
    await screen.findByTestId('segment-0');

    // "trek" never appears in the transcript; the (mock) semantic search maps it to "hiking".
    await user.type(screen.getByLabelText('Search query'), 'trek');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText(/1 relevant moment/)).toBeInTheDocument();
    const match = screen.getByTestId('segment-1');
    expect(match).toHaveAttribute('data-match', 'true');
    expect(within(match).getByText('82% match')).toBeInTheDocument();
    expect(screen.getByTestId('segment-0')).not.toHaveAttribute('data-match');

    // Literal keyword matches are additionally marked inside the text.
    await user.clear(screen.getByLabelText('Search query'));
    await user.type(screen.getByLabelText('Search query'), 'coffee');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const coffee = await screen.findByText('coffee', { selector: 'mark' });
    expect(screen.getByTestId('segment-2')).toContainElement(coffee);
  });

  it('tells the user when nothing matches', async () => {
    const video = seedReadyVideo();
    const { user } = renderWithProviders(<Harness videoId={video.id} />);
    await screen.findByTestId('segment-0');

    await user.type(screen.getByLabelText('Search query'), 'submarine');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText(/No relevant moments/)).toBeInTheDocument();
  });

  it('seeks the player when a segment is clicked', async () => {
    const video = seedReadyVideo();
    const onSeek = vi.fn();
    const { user } = renderWithProviders(<Harness videoId={video.id} onSeek={onSeek} />);

    await user.click(within(await screen.findByTestId('segment-2')).getByRole('button'));
    expect(onSeek).toHaveBeenCalledWith(8);
  });
});
