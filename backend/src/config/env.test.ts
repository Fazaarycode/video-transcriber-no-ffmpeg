import { describe, expect, it } from 'vitest';
import { loadConfig, parseDemoUsers } from './env.js';

const base = {
  DATABASE_URL: 'postgres://localhost/test',
  AUTH_JWT_SECRET: 'x'.repeat(32),
  GEMINI_API_KEY: 'key',
  STORAGE_DRIVER: 'local',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    const config = loadConfig(base);
    expect(config.upload.maxDurationSeconds).toBe(90);
    expect(config.auth.cookieSecure).toBe(true);
    expect(config.storage.driver).toBe('local');
  });

  it('requires R2 credentials when the R2 driver is selected', () => {
    expect(() => loadConfig({ ...base, STORAGE_DRIVER: 'r2' })).toThrow(/R2_BUCKET is required/);
  });

  it('accepts a complete R2 configuration', () => {
    const config = loadConfig({
      ...base,
      STORAGE_DRIVER: 'r2',
      R2_ACCOUNT_ID: 'acc',
      R2_ACCESS_KEY_ID: 'id',
      R2_SECRET_ACCESS_KEY: 'secret',
      R2_BUCKET: 'bucket',
    });
    expect(config.storage).toMatchObject({ driver: 'r2', bucket: 'bucket' });
  });

  it('reports every invalid variable', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL[\s\S]*AUTH_JWT_SECRET[\s\S]*GEMINI_API_KEY/);
  });
});

describe('parseDemoUsers', () => {
  it('parses user:password pairs (passwords may contain colons)', () => {
    expect(parseDemoUsers('demo:pw, admin:a:b')).toEqual([
      { username: 'demo', password: 'pw' },
      { username: 'admin', password: 'a:b' },
    ]);
  });

  it('rejects malformed entries', () => {
    expect(() => parseDemoUsers('nopassword')).toThrow(/Invalid AUTH_DEMO_USERS/);
  });
});
