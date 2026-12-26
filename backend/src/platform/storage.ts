import { NotFoundException } from '@nestjs/common';
import { AwsClient } from 'aws4fetch';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { join, resolve } from 'path';
import { env } from '../app.env';

/** Where file bytes live. They are encrypted before they get here, so neither a disk nor a bucket can read them. */
export interface Storage { put(id: string, data: Buffer): Promise<void>; get(id: string): Promise<Buffer>; remove(id: string): Promise<void> }

export class DiskStorage implements Storage {
  private dir: string;
  constructor(dir: string) { this.dir = resolve(dir); }
  async put(id: string, data: Buffer) { await mkdir(this.dir, { recursive: true, mode: 0o700 }); await writeFile(join(this.dir, id), data, { mode: 0o600 }); }
  get(id: string) { return readFile(join(this.dir, id)); }
  async remove(id: string) { await unlink(join(this.dir, id)).catch((e) => { if (e.code !== 'ENOENT') throw e; }); }
}

/** Any S3-compatible service: AWS, Cloudflare R2, MinIO and others. */
export class S3Storage implements Storage {
  private aws: AwsClient;
  constructor(private at: { endpoint: string; bucket: string; region: string; accessKeyId: string; secretAccessKey: string }) {
    this.aws = new AwsClient({ accessKeyId: at.accessKeyId, secretAccessKey: at.secretAccessKey, region: at.region, service: 's3', retries: 2 });
  }
  private async send(method: string, id: string, body?: Buffer) {
    const url = `${this.at.endpoint.replace(/\/$/, '')}/${this.at.bucket}/${id}`;
    const r = await this.aws.fetch(url, { method, body: body && new Uint8Array(body), signal: AbortSignal.timeout(30_000) });
    if (r.ok) return r;
    const code = /<Code>(\w{1,60})<\/Code>/.exec(await r.text())?.[1] ?? '';
    if (r.status === 404 && method !== 'PUT' && code !== 'NoSuchBucket') return null;
    // Status and code only: the full answer can repeat the address or the key ID. The name is what reaches the log.
    const e = new Error(`File storage answered ${[r.status, code].filter(Boolean).join(' ')} to ${method}`); e.name = `FileStorage${r.status}${code}`;
    throw e;
  }
  async put(id: string, data: Buffer) { await this.send('PUT', id, data); }
  async get(id: string) {
    const r = await this.send('GET', id);
    if (!r) throw new NotFoundException('File not found');
    return Buffer.from(await r.arrayBuffer());
  }
  async remove(id: string) { await this.send('DELETE', id); }
}

export const STORAGE = 'storage';
export const storageProvider = {
  provide: STORAGE,
  useFactory: (): Storage => env.S3_BUCKET
    ? new S3Storage({ endpoint: env.S3_ENDPOINT!, bucket: env.S3_BUCKET, region: env.S3_REGION, accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! })
    : new DiskStorage(env.FILE_DIR),
};
