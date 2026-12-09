import { createHash, timingSafeEqual } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type { DemoUser } from '../../config/env.js';
import { UnauthorizedError } from '../../shared/errors.js';

export interface AuthUser {
  id: string;
  username: string;
}

/** Compares secrets in constant time (hashing first equalises lengths). */
function safeEqual(a: string, b: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

/**
 * Demo authentication against a fixed list of users from configuration.
 * Replace this class with a real identity provider; the rest of the app only depends on AuthUser.
 */
export class AuthService {
  constructor(private readonly users: DemoUser[]) {}

  authenticate(username: string, password: string): AuthUser {
    const user = this.users.find((candidate) => candidate.username === username);
    // Always run the comparison so response time does not reveal whether the username exists.
    const passwordMatches = safeEqual(password, user?.password ?? '\0invalid');
    if (!user || !passwordMatches) throw new UnauthorizedError('Invalid username or password');
    return { id: user.username, username: user.username };
  }
}

/** Issues and verifies the signed session token stored in the HttpOnly cookie. */
export class SessionTokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  issue(user: AuthUser): Promise<string> {
    return new SignJWT({ username: user.username })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<AuthUser> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      if (!payload.sub || typeof payload.username !== 'string') throw new Error('Malformed token');
      return { id: payload.sub, username: payload.username };
    } catch {
      throw new UnauthorizedError('Session is invalid or expired');
    }
  }
}
