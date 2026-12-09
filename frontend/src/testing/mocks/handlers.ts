import { http, HttpResponse } from 'msw';
import type { SearchHit } from '@/types/api';
import { buildVideo, db, DEMO_USER } from './db';

/**
 * MSW handlers implementing the backend contract against the in-memory db.
 * "Semantic" search is faked with a tiny synonym table so tests can assert meaning-based matches.
 */

const API = '*/api';
const SYNONYMS: Record<string, string[]> = { trek: ['hiking'], espresso: ['coffee'], hello: ['welcome'] };

const error = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message } }, { status });

const unauthorized = () => error(401, 'UNAUTHORIZED', 'Authentication required');

function fakeSearch(query: string, videoIds: string[]): SearchHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const needles = words.flatMap((word) => [word, ...(SYNONYMS[word] ?? [])]);
  return videoIds.flatMap((videoId) => {
    const video = db.videos.find((v) => v.id === videoId)!;
    const transcript = db.transcripts.get(videoId);
    return (transcript?.segments ?? [])
      .filter((segment) => needles.some((needle) => segment.text.toLowerCase().includes(needle)))
      .map((segment) => ({
        videoId,
        videoName: video.originalName,
        segmentIndex: segment.index,
        startSeconds: segment.startSeconds,
        endSeconds: segment.endSeconds,
        text: segment.text,
        score: 0.82,
        semanticScore: 0.72,
        keywordMatch: words.some((word) => segment.text.toLowerCase().includes(word)),
      }));
  });
}

export const handlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { username: string; password: string };
    if (body.username !== DEMO_USER.username || body.password !== DEMO_USER.password) {
      return error(401, 'UNAUTHORIZED', 'Invalid username or password');
    }
    db.loggedIn = true;
    return HttpResponse.json(
      { user: { id: DEMO_USER.id, username: DEMO_USER.username } },
      { headers: { 'Set-Cookie': 'session=mock; HttpOnly; Secure; SameSite=Strict; Path=/api' } },
    );
  }),

  http.post(`${API}/auth/logout`, () => {
    db.loggedIn = false;
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/auth/me`, () =>
    db.loggedIn ? HttpResponse.json({ user: { id: DEMO_USER.id, username: DEMO_USER.username } }) : unauthorized(),
  ),

  http.get(`${API}/videos`, () => (db.loggedIn ? HttpResponse.json({ items: db.videos }) : unauthorized())),

  http.post(`${API}/videos`, async ({ request }) => {
    if (!db.loggedIn) return unauthorized();
    const file = (await request.formData()).get('file');
    // `instanceof File` is unreliable across the jsdom/undici realms, so check the shape instead.
    if (!file || typeof file === 'string') return error(400, 'VALIDATION_ERROR', 'Missing file');
    const video = buildVideo({ originalName: file.name, sizeBytes: file.size, status: 'pending', language: null, summary: null });
    db.videos.unshift(video);
    return HttpResponse.json(video, { status: 201 });
  }),

  http.get(`${API}/videos/:id`, ({ params }) => {
    if (!db.loggedIn) return unauthorized();
    const video = db.videos.find((v) => v.id === params.id);
    return video ? HttpResponse.json(video) : error(404, 'NOT_FOUND', 'Video not found');
  }),

  http.get(`${API}/videos/:id/status`, ({ params }) => {
    const video = db.videos.find((v) => v.id === params.id);
    if (!video) return error(404, 'NOT_FOUND', 'Video not found');
    const { id, status, errorMessage, updatedAt } = video;
    return HttpResponse.json({ id, status, errorMessage, updatedAt });
  }),

  http.get(`${API}/videos/:id/transcript`, ({ params }) => {
    const transcript = db.transcripts.get(String(params.id));
    return transcript ? HttpResponse.json(transcript) : error(409, 'CONFLICT', 'Transcript is not available yet');
  }),

  http.get(`${API}/videos/:id/search`, ({ params, request }) => {
    const q = new URL(request.url).searchParams.get('q') ?? '';
    return HttpResponse.json({ query: q, results: fakeSearch(q, [String(params.id)]) });
  }),

  http.get(`${API}/search`, ({ request }) => {
    const q = new URL(request.url).searchParams.get('q') ?? '';
    const ready = db.videos.filter((v) => v.status === 'ready').map((v) => v.id);
    return HttpResponse.json({ query: q, results: fakeSearch(q, ready) });
  }),

  http.post(`${API}/videos/:id/retry`, ({ params }) => {
    const video = db.videos.find((v) => v.id === params.id);
    if (!video || video.status !== 'failed') return error(409, 'CONFLICT', 'Only failed videos can be retried');
    Object.assign(video, { status: 'pending', errorMessage: null });
    return HttpResponse.json(video);
  }),

  http.delete(`${API}/videos/:id`, ({ params }) => {
    db.videos = db.videos.filter((v) => v.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),
];
