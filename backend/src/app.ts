import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { createAuthRouter, createRequireAuth } from './modules/auth/auth.http.js';
import type { AuthService, SessionTokenService } from './modules/auth/auth.service.js';
import { createSearchRouter } from './modules/search/search.http.js';
import type { SearchService } from './modules/search/search.service.js';
import { createVideoRouter } from './modules/videos/video.http.js';
import type { VideoService } from './modules/videos/video.service.js';
import type { VideoUploadService } from './modules/videos/video-upload.service.js';
import { createErrorHandler, notFoundHandler } from './shared/http/error-handler.js';
import type { Logger } from './shared/logger.js';

export interface AppDeps {
  logger: Logger;
  cookieSecure: boolean;
  openApiDocument: Record<string, unknown>;
  authService: AuthService;
  tokens: SessionTokenService;
  videoService: VideoService;
  uploadService: VideoUploadService;
  searchService: SearchService;
  uploadMiddleware: express.RequestHandler;
  healthCheck: () => Promise<void>;
}

/** Builds the Express app from already-constructed dependencies (no I/O happens here). */
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind the nginx reverse proxy

  // API documentation (Swagger UI needs its own CSP, so it is mounted before helmet).
  app.get('/api/openapi.json', (_req, res) => {
    res.json(deps.openApiDocument);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(deps.openApiDocument));

  app.use(helmet());
  app.use(pinoHttp({ logger: deps.logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    await deps.healthCheck();
    res.json({ status: 'ok' });
  });

  const requireAuth = createRequireAuth(deps.tokens);
  app.use(
    '/api/auth',
    createAuthRouter({
      authService: deps.authService,
      tokens: deps.tokens,
      requireAuth,
      cookieSecure: deps.cookieSecure,
    }),
  );
  app.use(
    '/api/videos',
    requireAuth,
    createVideoRouter({
      videoService: deps.videoService,
      uploadService: deps.uploadService,
      searchService: deps.searchService,
      uploadMiddleware: deps.uploadMiddleware,
    }),
  );
  app.use('/api/search', requireAuth, createSearchRouter(deps.searchService));

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));
  return app;
}
