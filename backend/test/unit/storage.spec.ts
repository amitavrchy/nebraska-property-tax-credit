import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { DiskStorage, S3Storage, Storage } from '../../src/platform/storage';

const kept = new Map<string, Buffer>(); let server: Server, broken = false, auth = '';
const id = '7b0f0f6e-0000-4000-8000-000000000001', data = Buffer.from([0, 1, 2, 250, 255]);
beforeAll((done) => {
  server = createServer((q, r) => {
    const parts: Buffer[] = []; auth = String(q.headers.authorization);
    q.on('data', (d) => parts.push(d)).on('end', () => {
      if (broken) return r.writeHead(403).end('<Error><Code>AccessDenied</Code><AWSAccessKeyId>key-1</AWSAccessKeyId></Error>');
      if (q.method === 'PUT') { kept.set(q.url!, Buffer.concat(parts)); return r.end(); }
      if (q.method === 'DELETE') { kept.delete(q.url!); return r.writeHead(204).end(); }
      return kept.has(q.url!) ? r.end(kept.get(q.url!)) : r.writeHead(404).end();
    });
  }).listen(0, done);
});
afterAll((done) => { server.close(done); });
const s3 = () => new S3Storage({ endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, bucket: 'files', region: 'auto', accessKeyId: 'key-1', secretAccessKey: 'secret-1' });

describe.each<[string, () => Promise<Storage>]>([['disk', async () => new DiskStorage(join(await mkdtemp(join(tmpdir(), 'store-')), 'new'))], ['S3', async () => s3()]])('%s storage', (_n, make) => {
  it('gives back the same bytes, and nothing after removal', async () => {
    const s = await make();
    await s.put(id, data); expect((await s.get(id)).equals(data)).toBe(true);
    await s.remove(id); await s.remove(id); await expect(s.get(id)).rejects.toThrow();
  });
});
it('signs S3 requests and keeps keys out of its errors', async () => {
  await s3().put(id, data); expect(kept.has(`/files/${id}`)).toBe(true); expect(auth).toMatch(/^AWS4-HMAC-SHA256 Credential=key-1\//);
  broken = true; await expect(s3().put(id, data)).rejects.toThrow(/^File storage answered 403 AccessDenied to PUT$/); broken = false;
});
