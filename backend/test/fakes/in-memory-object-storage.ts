import { readFile, writeFile } from 'node:fs/promises';
import type { ObjectStorage, PlaybackSource } from '../../src/providers/storage/object-storage.js';

export class InMemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  async uploadFile(key: string, filePath: string, contentType: string): Promise<void> {
    this.objects.set(key, { body: await readFile(filePath), contentType });
  }

  async putObject(key: string, body: string | Buffer, contentType: string): Promise<void> {
    this.objects.set(key, { body: Buffer.from(body), contentType });
  }

  async getObject(key: string): Promise<Buffer> {
    const object = this.objects.get(key);
    if (!object) throw new Error(`No such key: ${key}`);
    return object.body;
  }

  async downloadToFile(key: string, destinationPath: string): Promise<void> {
    await writeFile(destinationPath, await this.getObject(key));
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async getPlaybackSource(key: string): Promise<PlaybackSource> {
    return { kind: 'redirect', url: `https://storage.test/${key}?signature=fake` };
  }
}
