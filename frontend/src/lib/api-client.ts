import axios, { AxiosError, type AxiosProgressEvent } from 'axios';
import { API_BASE_URL } from '@/config/constants';
import type { ApiErrorBody } from '@/types/api';

/** Normalised error thrown by every API call. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Session auth is an HttpOnly cookie set by the server: the browser attaches it automatically
 * (`withCredentials`) and JavaScript never reads or stores a token.
 */
const client = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

client.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (error instanceof AxiosError) {
      const body = error.response?.data as Partial<ApiErrorBody> | undefined;
      return Promise.reject(
        new ApiError(
          error.response?.status ?? 0,
          body?.error?.code ?? 'NETWORK_ERROR',
          body?.error?.message ?? error.message,
        ),
      );
    }
    return Promise.reject(error);
  },
);

export const api = {
  get: <T>(url: string, params?: Record<string, unknown>) =>
    client.get<T>(url, { params }).then((response) => response.data),

  post: <T>(url: string, body?: unknown) => client.post<T>(url, body).then((response) => response.data),

  delete: (url: string) => client.delete(url).then(() => undefined),

  upload: <T>(url: string, form: FormData, onProgress?: (fraction: number) => void) =>
    client
      .post<T>(url, form, {
        onUploadProgress: (event: AxiosProgressEvent) => {
          if (onProgress && event.total) onProgress(event.loaded / event.total);
        },
      })
      .then((response) => response.data),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong';
}
