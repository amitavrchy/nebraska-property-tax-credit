import { BadRequestException, Controller, Get, Inject, Injectable, NotFoundException, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { env } from '../app.env';
import { Public } from './context';
import { decrypt, encrypt, safeEqual, sha256, sign } from './crypto';
import { PrismaService } from './prisma.service';
import { Storage, STORAGE } from './storage';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Trusts the bytes, not the name or the browser-supplied type. */
export function sniffMime(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

/** Files are AES-256-GCM encrypted before they reach the disk or the bucket. */
@Injectable()
export class FileService {
  constructor(private db: PrismaService, @Inject(STORAGE) private store: Storage) {}

  async save(owner: { orgId?: string | null; userId?: string | null }, name: string, data: Buffer) {
    if (!data?.length) throw new BadRequestException('Choose a file to upload');
    if (data.length > MAX_FILE_BYTES) throw new BadRequestException('Files must be 10 MB or smaller');
    const mime = sniffMime(data);
    if (!mime) throw new BadRequestException('Upload a PDF, PNG or JPEG file');
    const id = randomUUID();
    await this.store.put(id, encrypt(data));
    const safeName = name.replace(/[^\w.\- ]+/g, '_').slice(-120) || 'file';
    try {
      return await this.db.storedFile.create({ data: { id, orgId: owner.orgId, ownerId: owner.userId, name: safeName, mime, size: data.length, sha256: sha256(data) } });
    } catch (e) { await this.store.remove(id).catch(() => {}); throw e; }
  }
  async read(id: string) {
    const file = await this.db.storedFile.findUnique({ where: { id } });
    if (!file) throw new NotFoundException('File not found');
    return { file, data: decrypt(await this.store.get(file.id)) };
  }
  async remove(id: string) {
    await this.db.storedFile.deleteMany({ where: { id } });
    await this.store.remove(id).catch(() => {});
  }
  /** Call only after checking that the user may see the file. */
  signedUrl(id: string, seconds = 300) {
    const exp = Math.floor(Date.now() / 1000) + seconds;
    return `${env.PUBLIC_API_URL}/v1/files/${id}?exp=${exp}&sig=${sign(`${id}.${exp}`)}`;
  }
  check(id: string, exp: string, sig: string) {
    return /^\d+$/.test(exp ?? '') && Number(exp) > Date.now() / 1000 && safeEqual(sig ?? '', sign(`${id}.${exp}`));
  }
}

@Controller('v1/files')
export class FileController {
  constructor(private files: FileService) {}
  @Public() @Get(':id') async get(@Param('id', ParseUUIDPipe) id: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res() res: Response) {
    if (!this.files.check(id, String(exp ?? ''), String(sig ?? ''))) throw new NotFoundException('This link has expired');
    const { file, data } = await this.files.read(id);
    res.set({ 'Content-Type': file.mime, 'Content-Disposition': `inline; filename="${file.name}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(data);
  }
}
