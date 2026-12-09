import type { Transcript, Video } from '@/types/api';

/** Mutable in-memory backend state for MSW handlers. Reset after every test. */

export const DEMO_USER = { id: 'demo', username: 'demo', password: 'demo1234' };

type Db = {
  loggedIn: boolean;
  videos: Video[];
  transcripts: Map<string, Transcript>;
};

export const db: Db = { loggedIn: false, videos: [], transcripts: new Map() };

export function resetDb() {
  db.loggedIn = false;
  db.videos = [];
  db.transcripts = new Map();
}

let counter = 0;

export function buildVideo(overrides: Partial<Video> = {}): Video {
  counter++;
  const id = overrides.id ?? `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
  return {
    id,
    originalName: `clip-${counter}.mp4`,
    mimeType: 'video/mp4',
    sizeBytes: 5 * 1024 * 1024,
    durationSeconds: 42,
    status: 'ready',
    errorMessage: null,
    language: 'en',
    summary: 'A hiker reviews a coffee shop at the bottom of a mountain.',
    mediaUrl: `/api/videos/${id}/media`,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

export function seedReadyVideo(overrides: Partial<Video> = {}): Video {
  const video = buildVideo({ status: 'ready', ...overrides });
  db.videos.push(video);
  db.transcripts.set(video.id, {
    videoId: video.id,
    language: 'en',
    summary: video.summary,
    model: 'gemini-test',
    createdAt: '2026-01-01T10:01:00.000Z',
    segments: [
      { index: 0, startSeconds: 0, endSeconds: 3, text: 'Welcome back to the channel everyone.' },
      { index: 1, startSeconds: 3, endSeconds: 8, text: 'Today we are hiking up the mountain trail.' },
      { index: 2, startSeconds: 8, endSeconds: 12, text: 'My favourite coffee shop is right at the bottom.' },
    ],
  });
  return video;
}
