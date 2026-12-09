import { Router, type CookieOptions, type RequestHandler } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors.js';
import type { AuthService, AuthUser, SessionTokenService } from './auth.service.js';

export const SESSION_COOKIE = 'session';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Returns the authenticated user set by `requireAuth`. */
export function currentUser(req: Express.Request): AuthUser {
  if (!req.user) throw new UnauthorizedError();
  return req.user;
}

export function createRequireAuth(tokens: SessionTokenService): RequestHandler {
  return async (req, _res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token.length === 0) {
      next(new UnauthorizedError());
      return;
    }
    req.user = await tokens.verify(token);
    next();
  };
}

const loginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

export interface AuthRouterDeps {
  authService: AuthService;
  tokens: SessionTokenService;
  requireAuth: RequestHandler;
  cookieSecure: boolean;
}

/**
 * The session token is only ever sent as an HttpOnly cookie: JavaScript cannot read it,
 * so it never touches localStorage/sessionStorage. SameSite=Strict blocks cross-site requests (CSRF).
 */
export function createAuthRouter(deps: AuthRouterDeps): Router {
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: deps.cookieSecure,
    sameSite: 'strict',
    path: '/api',
  };
  const router = Router();

  router.post('/login', async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const user = deps.authService.authenticate(username, password);
    const token = await deps.tokens.issue(user);
    res
      .cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: deps.tokens.ttlSeconds * 1000 })
      .json({ user });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, cookieOptions).status(204).end();
  });

  router.get('/me', deps.requireAuth, (req, res) => {
    res.json({ user: currentUser(req) });
  });

  return router;
}
