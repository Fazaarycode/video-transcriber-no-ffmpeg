import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { UnsupportedMediaTypeError, ValidationError } from '../../shared/errors.js';
import { currentUser } from '../auth/auth.http.js';
import { searchQuerySchema, toSearchHitDto } from '../search/search.http.js';
import type { SearchService } from '../search/search.service.js';
import { toTranscriptDto, toVideoDto, toVideoStatusDto } from './video.dto.js';
import { SUPPORTED_VIDEO_TYPES } from './video.model.js';
import type { VideoService } from './video.service.js';
import type { VideoUploadService } from './video-upload.service.js';

const idParamSchema = z.object({ id: z.uuid('Invalid video id') });

/** Multipart parser that streams the upload to a temp file and rejects other extensions early. */
export function createUploadMiddleware(tmpDir: string, maxBytes: number): RequestHandler {
  const uploadDir = path.join(tmpDir, 'uploads');
  mkdirSync(uploadDir, { recursive: true });
  return multer({
    dest: uploadDir,
    limits: { fileSize: maxBytes, files: 1, fields: 5 },
    fileFilter: (_req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      if (extension in SUPPORTED_VIDEO_TYPES) callback(null, true);
      else callback(new UnsupportedMediaTypeError('Only .mp4 and .mov videos are supported'));
    },
  }).single('file');
}

export interface VideoRouterDeps {
  videoService: VideoService;
  uploadService: VideoUploadService;
  searchService: SearchService;
  uploadMiddleware: RequestHandler;
}

/** Thin HTTP adapter: parse input → call a service → map to DTO. No business rules here. */
export function createVideoRouter(deps: VideoRouterDeps): Router {
  const router = Router();
  const { videoService, uploadService, searchService } = deps;

  router.post('/', deps.uploadMiddleware, async (req, res) => {
    const file = req.file;
    if (!file) throw new ValidationError('Attach the video as multipart form field "file"');
    try {
      const video = await uploadService.upload(currentUser(req).id, {
        path: file.path,
        originalName: file.originalname,
        sizeBytes: file.size,
      });
      res.status(201).location(`/api/videos/${video.id}`).json(toVideoDto(video));
    } finally {
      await rm(file.path, { force: true });
    }
  });

  router.get('/', async (req, res) => {
    const videos = await videoService.list(currentUser(req).id);
    res.json({ items: videos.map(toVideoDto) });
  });

  router.get('/:id', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(toVideoDto(await videoService.get(currentUser(req).id, id)));
  });

  router.get('/:id/status', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(toVideoStatusDto(await videoService.get(currentUser(req).id, id)));
  });

  router.get('/:id/transcript', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(toTranscriptDto(await videoService.getTranscript(currentUser(req).id, id)));
  });

  router.get('/:id/search', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const { q, limit } = searchQuerySchema.parse(req.query);
    const { query, results } = await searchService.searchVideo(currentUser(req).id, id, q, limit);
    res.json({ query, results: results.map(toSearchHitDto) });
  });

  router.get('/:id/media', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const source = await videoService.getPlaybackSource(currentUser(req).id, id);
    if (source.kind === 'redirect') res.redirect(302, source.url);
    else res.sendFile(source.path);
  });

  router.post('/:id/retry', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(toVideoDto(await videoService.retry(currentUser(req).id, id)));
  });

  router.delete('/:id', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    await videoService.delete(currentUser(req).id, id);
    res.status(204).end();
  });

  return router;
}
