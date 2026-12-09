import SwaggerParser from '@apidevtools/swagger-parser';
import { describe, expect, it } from 'vitest';
import { loadOpenApiDocument } from '../src/container.js';

/** Guards the API contract: the spec must be valid and document every implemented route. */

const IMPLEMENTED_ROUTES = [
  'GET /api/health',
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'GET /api/auth/me',
  'GET /api/videos',
  'POST /api/videos',
  'GET /api/videos/{id}',
  'DELETE /api/videos/{id}',
  'GET /api/videos/{id}/status',
  'GET /api/videos/{id}/transcript',
  'GET /api/videos/{id}/search',
  'GET /api/videos/{id}/media',
  'POST /api/videos/{id}/retry',
  'GET /api/search',
];

describe('OpenAPI contract', () => {
  it('is a valid OpenAPI document', async () => {
    await expect(SwaggerParser.validate(structuredClone(loadOpenApiDocument()) as never)).resolves.toBeDefined();
  });

  it('documents exactly the implemented routes', () => {
    const paths = loadOpenApiDocument().paths as Record<string, Record<string, unknown>>;
    const documented = Object.entries(paths).flatMap(([route, item]) =>
      Object.keys(item)
        .filter((key) => ['get', 'post', 'put', 'patch', 'delete'].includes(key))
        .map((method) => `${method.toUpperCase()} ${route}`),
    );
    expect(documented.sort()).toEqual([...IMPLEMENTED_ROUTES].sort());
  });
});
