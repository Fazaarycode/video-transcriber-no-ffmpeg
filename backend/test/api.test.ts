import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeEmbedder, sampleTranscription } from './fakes/fake-ai.js';
import { buildMovie } from './fixtures/movie.js';
import { buildTestApp } from './helpers.js';

/** End-to-end HTTP tests: real routes, middleware and services; in-memory adapters. */

type TestContext = ReturnType<typeof buildTestApp>;

async function login(ctx: TestContext, username = 'alice', password = `${username}-pass`) {
  const agent = request.agent(ctx.app);
  await agent.post('/api/auth/login').send({ username, password }).expect(200);
  return agent;
}

async function upload(agent: request.Agent, durationSeconds = 30, name = 'clip.mp4') {
  return agent.post('/api/videos').attach('file', buildMovie({ durationSeconds }), name);
}

/** Simulates the worker finishing a transcription. */
async function completeTranscription(ctx: TestContext, videoId: string) {
  const embeddings = await new FakeEmbedder().embedDocuments(sampleTranscription.segments.map((s) => s.text));
  const transcriptKey = await ctx.transcripts.save({
    videoId,
    model: 'fake-stt',
    createdAt: new Date().toISOString(),
    ...sampleTranscription,
  });
  await ctx.store.claimNext();
  await ctx.store.complete(videoId, {
    transcriptKey,
    language: sampleTranscription.language,
    summary: sampleTranscription.summary,
    segments: sampleTranscription.segments.map((s, i) => ({ ...s, embedding: embeddings[i]! })),
  });
}

let ctx: TestContext;
beforeEach(() => {
  ctx = buildTestApp();
});

describe('auth', () => {
  it('sets an HttpOnly, Secure, SameSite=Strict session cookie on login', async () => {
    const res = await request(buildTestApp({ cookieSecure: true }).app)
      .post('/api/auth/login')
      .send({ username: 'alice', password: 'alice-pass' })
      .expect(200);

    expect(res.body).toEqual({ user: { id: 'alice', username: 'alice' } });
    const cookie = res.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toMatch(/^session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api/);
    // The token must never appear in the JSON body (nothing for JS to put in storage).
    expect(JSON.stringify(res.body)).not.toMatch(/eyJ/);
  });

  it('rejects wrong credentials', async () => {
    const res = await request(ctx.app).post('/api/auth/login').send({ username: 'alice', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('validates the login body', async () => {
    await request(ctx.app).post('/api/auth/login').send({ username: '' }).expect(400);
  });

  it('protects routes and supports /me and logout', async () => {
    await request(ctx.app).get('/api/videos').expect(401);
    await request(ctx.app).get('/api/videos').set('Cookie', 'session=forged.token.value').expect(401);

    const agent = await login(ctx);
    expect((await agent.get('/api/auth/me').expect(200)).body.user.username).toBe('alice');

    const logout = await agent.post('/api/auth/logout').expect(204);
    expect(logout.headers['set-cookie']?.[0]).toMatch(/session=;/);
  });
});

describe('videos', () => {
  it('uploads a short and lists it as pending', async () => {
    const agent = await login(ctx);
    const res = await upload(agent, 42);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ originalName: 'clip.mp4', status: 'pending', durationSeconds: 42 });
    expect(res.headers.location).toBe(`/api/videos/${res.body.id}`);

    const list = await agent.get('/api/videos').expect(200);
    expect(list.body.items).toHaveLength(1);

    const status = await agent.get(`/api/videos/${res.body.id}/status`).expect(200);
    expect(status.body).toMatchObject({ id: res.body.id, status: 'pending' });
  });

  it('rejects videos over 90 seconds, wrong formats and missing files', async () => {
    const agent = await login(ctx);
    expect((await upload(agent, 120)).status).toBe(422);
    expect((await upload(agent, 10, 'clip.webm')).status).toBe(415);
    expect((await agent.post('/api/videos').attach('file', Buffer.from('nope'), 'x.mp4')).status).toBe(415);
    expect((await agent.post('/api/videos').field('foo', 'bar')).status).toBe(400);
  });

  it('rejects files above the size limit with 413', async () => {
    const agent = await login(ctx);
    const res = await agent.post('/api/videos').attach('file', Buffer.alloc(6 * 1024 * 1024), 'big.mp4');
    expect(res.status).toBe(413);
  });

  it("hides other users' videos", async () => {
    const alice = await login(ctx);
    const { body: video } = await upload(alice);

    const bob = await login(ctx, 'bob');
    expect((await bob.get('/api/videos')).body.items).toEqual([]);
    await bob.get(`/api/videos/${video.id}`).expect(404);
    await bob.delete(`/api/videos/${video.id}`).expect(404);
  });

  it('returns 400 for malformed ids', async () => {
    const agent = await login(ctx);
    await agent.get('/api/videos/not-a-uuid').expect(400);
  });

  it('serves the transcript from storage once ready', async () => {
    const agent = await login(ctx);
    const { body: video } = await upload(agent);

    await agent.get(`/api/videos/${video.id}/transcript`).expect(409);
    await completeTranscription(ctx, video.id);

    const res = await agent.get(`/api/videos/${video.id}/transcript`).expect(200);
    expect(res.body).toMatchObject({ videoId: video.id, language: 'en', model: 'fake-stt' });
    expect(res.body.segments).toHaveLength(3);
    expect((await agent.get(`/api/videos/${video.id}`)).body.status).toBe('ready');
  });

  it('redirects media requests to a signed storage URL', async () => {
    const agent = await login(ctx);
    const { body: video } = await upload(agent);
    const res = await agent.get(`/api/videos/${video.id}/media`).expect(302);
    expect(res.headers.location).toContain('signature=');
  });

  it('retries only failed videos', async () => {
    const agent = await login(ctx);
    const { body: video } = await upload(agent);
    await agent.post(`/api/videos/${video.id}/retry`).expect(409);

    await ctx.store.claimNext();
    await ctx.store.fail(video.id, 'boom', { maxAttempts: 1, retryDelaySeconds: 0 });
    expect((await agent.get(`/api/videos/${video.id}/status`)).body).toMatchObject({
      status: 'failed',
      errorMessage: 'boom',
    });

    const res = await agent.post(`/api/videos/${video.id}/retry`).expect(200);
    expect(res.body.status).toBe('pending');
  });

  it('deletes the video, its file and its transcript', async () => {
    const agent = await login(ctx);
    const { body: video } = await upload(agent);
    await completeTranscription(ctx, video.id);
    expect(ctx.storage.objects.size).toBe(2);

    await agent.delete(`/api/videos/${video.id}`).expect(204);
    expect(ctx.storage.objects.size).toBe(0);
    await agent.get(`/api/videos/${video.id}`).expect(404);
  });
});

describe('search', () => {
  it('finds semantically related segments within a video', async () => {
    const agent = await login(ctx);
    const { body: video } = await upload(agent);
    await completeTranscription(ctx, video.id);

    // "trek" is a synonym of "hiking" in the fake embedder: no shared words, still a match.
    const res = await agent.get(`/api/videos/${video.id}/search`).query({ q: 'trek mountain trail' }).expect(200);
    expect(res.body.query).toBe('trek mountain trail');
    expect(res.body.results[0]).toMatchObject({ segmentIndex: 1, videoId: video.id, keywordMatch: true });
    expect(res.body.results[0].score).toBeGreaterThan(0.5);
  });

  it('refuses to search videos that are not ready', async () => {
    const agent = await login(ctx);
    const { body: video } = await upload(agent);
    await agent.get(`/api/videos/${video.id}/search`).query({ q: 'coffee' }).expect(409);
  });

  it('validates the query', async () => {
    const agent = await login(ctx);
    await agent.get('/api/search').query({ q: '   ' }).expect(400);
    await agent.get('/api/search').query({ q: 'x', limit: 500 }).expect(400);
  });

  it('searches across all of the user only', async () => {
    const alice = await login(ctx);
    const { body: video } = await upload(alice, 30, 'coffee.mp4');
    await completeTranscription(ctx, video.id);

    const res = await alice.get('/api/search').query({ q: 'espresso shop' }).expect(200);
    expect(res.body.results[0]).toMatchObject({ videoName: 'coffee.mp4', segmentIndex: 2 });

    const bob = await login(ctx, 'bob');
    expect((await bob.get('/api/search').query({ q: 'espresso shop' })).body.results).toEqual([]);
  });
});

describe('system', () => {
  it('exposes health, the OpenAPI document and Swagger UI', async () => {
    await request(ctx.app).get('/api/health').expect(200, { status: 'ok' });
    expect((await request(ctx.app).get('/api/openapi.json')).body.openapi).toBe('3.0.3');
    await request(ctx.app).get('/api/docs/').expect(200);
  });

  it('returns JSON 404s for unknown routes', async () => {
    const res = await request(ctx.app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
