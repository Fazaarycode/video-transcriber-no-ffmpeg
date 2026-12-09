/** How a client should fetch a stored video for playback. */
export type PlaybackSource =
  | { kind: 'redirect'; url: string } // e.g. a short-lived presigned R2 URL
  | { kind: 'file'; path: string }; // served directly by the API (local driver)

/**
 * Object storage port. Implemented by Cloudflare R2 (production) and the local
 * filesystem (offline development / tests). Callers never know which one they use.
 */
export interface ObjectStorage {
  uploadFile(key: string, filePath: string, contentType: string): Promise<void>;
  putObject(key: string, body: string | Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  downloadToFile(key: string, destinationPath: string): Promise<void>;
  delete(key: string): Promise<void>;
  getPlaybackSource(key: string, contentType: string): Promise<PlaybackSource>;
}
