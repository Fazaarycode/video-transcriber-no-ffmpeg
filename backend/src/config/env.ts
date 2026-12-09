import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

/**
 * Single source of truth for runtime configuration.
 * Every variable is validated once at startup so the rest of the code can rely on typed values.
 */

const booleanFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    DATABASE_URL: z.string().min(1),

    // --- Auth (demo only) ---
    AUTH_JWT_SECRET: z.string().min(32, 'AUTH_JWT_SECRET must be at least 32 characters'),
    AUTH_DEMO_USERS: z.string().default('demo:demo1234'),
    AUTH_SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(480),
    COOKIE_SECURE: booleanFromString.default(true),

    // --- Uploads ---
    UPLOAD_MAX_MB: z.coerce.number().positive().default(200),
    UPLOAD_MAX_DURATION_SECONDS: z.coerce.number().positive().default(90),
    TMP_DIR: z.string().default(path.join(os.tmpdir(), 'shorts-transcriber')),

    // --- Object storage ---
    STORAGE_DRIVER: z.enum(['r2', 'local']).default('r2'),
    LOCAL_STORAGE_DIR: z.string().default('./data/storage'),
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET: z.string().optional(),
    R2_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),

    // --- Gemini (speech-to-text + embeddings) ---
    GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),
    GEMINI_TRANSCRIPTION_MODEL: z.string().default('gemini-3.8-flash'),
    GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-2'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),

    // --- Semantic search ---
    SEARCH_MIN_SCORE: z.coerce.number().min(-1).max(1).default(0.6),
    SEARCH_KEYWORD_BOOST: z.coerce.number().min(0).max(1).default(0.15),
    SEARCH_DEFAULT_LIMIT: z.coerce.number().int().positive().default(10),

    // --- Transcription worker ---
    WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
    WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
    WORKER_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
    WORKER_RETRY_DELAY_SECONDS: z.coerce.number().int().nonnegative().default(30),
    WORKER_STALE_JOB_MINUTES: z.coerce.number().int().positive().default(5),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER !== 'r2') return;
    const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'] as const;
    for (const key of required) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when STORAGE_DRIVER=r2`,
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export interface DemoUser {
  username: string;
  password: string;
}

export interface AppConfig {
  env: Env['NODE_ENV'];
  port: number;
  logLevel: Env['LOG_LEVEL'];
  databaseUrl: string;
  auth: {
    jwtSecret: string;
    demoUsers: DemoUser[];
    sessionTtlMinutes: number;
    cookieSecure: boolean;
  };
  upload: {
    maxBytes: number;
    maxDurationSeconds: number;
    tmpDir: string;
  };
  storage:
    | { driver: 'local'; directory: string }
    | {
        driver: 'r2';
        accountId: string;
        accessKeyId: string;
        secretAccessKey: string;
        bucket: string;
        signedUrlTtlSeconds: number;
      };
  gemini: {
    apiKey: string;
    transcriptionModel: string;
    embeddingModel: string;
    embeddingDimensions: number;
  };
  search: {
    minScore: number;
    keywordBoost: number;
    defaultLimit: number;
  };
  worker: {
    concurrency: number;
    pollIntervalMs: number;
    maxAttempts: number;
    retryDelaySeconds: number;
    staleJobMinutes: number;
  };
}

/** Parses `user:pass,user2:pass2` into a list of demo accounts. */
export function parseDemoUsers(raw: string): DemoUser[] {
  return raw
    .split(',')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const separator = pair.indexOf(':');
      if (separator <= 0 || separator === pair.length - 1) {
        throw new Error(`Invalid AUTH_DEMO_USERS entry "${pair}". Expected "username:password".`);
      }
      return { username: pair.slice(0, separator), password: pair.slice(separator + 1) };
    });
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const env = parsed.data;

  return {
    env: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    auth: {
      jwtSecret: env.AUTH_JWT_SECRET,
      demoUsers: parseDemoUsers(env.AUTH_DEMO_USERS),
      sessionTtlMinutes: env.AUTH_SESSION_TTL_MINUTES,
      cookieSecure: env.COOKIE_SECURE,
    },
    upload: {
      maxBytes: Math.round(env.UPLOAD_MAX_MB * 1024 * 1024),
      maxDurationSeconds: env.UPLOAD_MAX_DURATION_SECONDS,
      tmpDir: env.TMP_DIR,
    },
    storage:
      env.STORAGE_DRIVER === 'local'
        ? { driver: 'local', directory: path.resolve(env.LOCAL_STORAGE_DIR) }
        : {
            driver: 'r2',
            accountId: env.R2_ACCOUNT_ID!,
            accessKeyId: env.R2_ACCESS_KEY_ID!,
            secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
            bucket: env.R2_BUCKET!,
            signedUrlTtlSeconds: env.R2_SIGNED_URL_TTL_SECONDS,
          },
    gemini: {
      apiKey: env.GEMINI_API_KEY,
      transcriptionModel: env.GEMINI_TRANSCRIPTION_MODEL,
      embeddingModel: env.GEMINI_EMBEDDING_MODEL,
      embeddingDimensions: env.EMBEDDING_DIMENSIONS,
    },
    search: {
      minScore: env.SEARCH_MIN_SCORE,
      keywordBoost: env.SEARCH_KEYWORD_BOOST,
      defaultLimit: env.SEARCH_DEFAULT_LIMIT,
    },
    worker: {
      concurrency: env.WORKER_CONCURRENCY,
      pollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
      maxAttempts: env.WORKER_MAX_ATTEMPTS,
      retryDelaySeconds: env.WORKER_RETRY_DELAY_SECONDS,
      staleJobMinutes: env.WORKER_STALE_JOB_MINUTES,
    },
  };
}
