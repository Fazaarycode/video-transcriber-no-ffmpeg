import { describe, expect, it, vi } from 'vitest';
import { buildVideo, db, seedReadyVideo } from '@/testing/mocks/db';
import { renderApp, screen, waitFor } from '@/testing/test-utils';

/** User-flow tests through the real router, layout and features. */

describe('authentication flow', () => {
  it('redirects anonymous users to login, then back after signing in', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { user, router } = renderApp('/', { loggedIn: false });

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?redirectTo=%2F');

    await user.type(screen.getByLabelText('Username'), 'demo');
    await user.type(screen.getByLabelText('Password'), 'demo1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Upload a short')).toBeInTheDocument();
    expect(screen.getByText('demo')).toBeInTheDocument();
    // The session lives in an HttpOnly cookie only; nothing is written to web storage.
    expect(setItem).not.toHaveBeenCalled();
  });

  it('shows an error for wrong credentials', async () => {
    const { user } = renderApp('/login', { loggedIn: false });
    await user.type(await screen.findByLabelText('Username'), 'demo');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password');
  });

  it('logs out', async () => {
    const { user } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(db.loggedIn).toBe(false);
  });
});

describe('video flows', () => {
  it('opens a ready video with its transcript from the list', async () => {
    seedReadyVideo({ originalName: 'mountain.mp4' });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'View transcript' }));

    expect(await screen.findByRole('heading', { name: 'mountain.mp4' })).toBeInTheDocument();
    expect(await screen.findByText('Today we are hiking up the mountain trail.')).toBeInTheDocument();
  });

  it('shows progress for videos that are still transcribing', async () => {
    const video = buildVideo({ status: 'transcribing' });
    db.videos.push(video);
    renderApp(`/videos/${video.id}`);

    expect(await screen.findByText(/Gemini is transcribing this video/)).toBeInTheDocument();
  });

  it('finds moments across all transcripts and deep-links into the video', async () => {
    seedReadyVideo({ originalName: 'cafe.mp4' });
    const { user, router } = renderApp('/');

    await user.type(await screen.findByLabelText('Search all transcripts'), 'espresso');
    await user.click(screen.getAllByRole('button', { name: 'Search' })[0]!);
    await user.click(await screen.findByRole('link', { name: /cafe\.mp4 · 0:08/ }));

    await waitFor(() => expect(router.state.location.search).toBe('?q=espresso&t=8'));
    expect(await screen.findByText(/1 relevant moment/)).toBeInTheDocument();
  });

  it('shows a 404 page for unknown routes', async () => {
    renderApp('/does/not/exist');
    expect(await screen.findByText(/404/)).toBeInTheDocument();
  });
});
