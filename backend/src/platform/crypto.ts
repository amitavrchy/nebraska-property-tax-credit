import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'crypto';
import { env } from '../app.env';

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const key = () => Buffer.from(env.DATA_KEY, 'base64');
/** Separate keys per purpose, so a signature can never be confused with a lookup hash. */
const subkey = (purpose: string) => createHmac('sha256', key()).update(purpose).digest();

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((ok, fail) => scrypt(password.normalize('NFKC'), salt, 32, SCRYPT, (e, k) => (e ? fail(e) : ok(k))));
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}
export async function verifyPassword(password: string, stored: string | null | undefined) {
  // Do the same work for unknown accounts so response time does not reveal who has one.
  const [, salt, hash] = (stored ?? `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`).split('$');
  const actual = await derive(password, Buffer.from(salt, 'base64'));
  return timingSafeEqual(actual, Buffer.from(hash, 'base64')) && !!stored;
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
/** Keyed hash for looking up encrypted values such as phone numbers. */
export const lookupHash = (v: string) => createHmac('sha256', subkey('lookup')).update(v).digest('hex');
export const sign = (v: string) => createHmac('sha256', subkey('url')).update(v).digest('base64url');
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function encrypt(plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', subkey('data'), iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function decrypt(sealed: Buffer): Buffer {
  const d = createDecipheriv('aes-256-gcm', subkey('data'), sealed.subarray(0, 12));
  d.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([d.update(sealed.subarray(28)), d.final()]);
}
export const encryptText = (v: string) => encrypt(Buffer.from(v, 'utf8')).toString('base64');
export const decryptText = (v: string) => decrypt(Buffer.from(v, 'base64')).toString('utf8');
