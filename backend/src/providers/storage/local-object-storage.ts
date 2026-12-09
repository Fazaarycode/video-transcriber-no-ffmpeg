import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ObjectStorage, PlaybackSource } from './object-storage.js';

/**
 * Filesystem-backed storage for offline development and tests.
 * Production uses R2; switch with STORAGE_DRIVER.
 */
export class LocalObjectStorage implements ObjectStorage {
  constructor(private readonly rootDir: string) {}

  /** Resolves a key under the root and refuses anything that escapes it. */
  private resolve(key: string): string {
    const fullPath = path.resolve(this.rootDir, key);
    if (!fullPath.startsWith(path.resolve(this.rootDir) + path.sep)) {
      throw new Error(`Invalid storage key: ${key}`);
    }
    return fullPath;
  }

  private async ensureParent(filePath: string): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
  }

  async uploadFile(key: string, filePath: string): Promise<void> {
    const target = this.resolve(key);
    await this.ensureParent(target);
    await copyFile(filePath, target);
  }

  async putObject(key: string, body: string | Buffer): Promise<void> {
    const target = this.resolve(key);
    await this.ensureParent(target);
    await writeFile(target, body);
  }

  async getObject(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async downloadToFile(key: string, destinationPath: string): Promise<void> {
    await this.ensureParent(destinationPath);
    await copyFile(this.resolve(key), destinationPath);
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  async getPlaybackSource(key: string): Promise<PlaybackSource> {
    return { kind: 'file', path: this.resolve(key) };
  }
}
