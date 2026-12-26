import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { dirname, join } from 'path';
import type { Worker } from 'tesseract.js';

/** Reads text from images on this machine. Nothing is sent to an outside service. */
@Injectable()
export class OcrService implements OnModuleDestroy {
  private worker?: Promise<Worker>;
  private queue: Promise<unknown> = Promise.resolve();
  private start() {
    return (this.worker ??= (async () => {
      const { createWorker } = await import('tesseract.js');
      const langPath = join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
      return createWorker('eng', 1, { langPath, cacheMethod: 'none', gzip: true });
    })().catch((e) => { this.worker = undefined; throw e; }));
  }
  /** One image at a time: recognition is CPU heavy. */
  read(image: Buffer): Promise<string> {
    const job = this.queue.then(async () => (await (await this.start()).recognize(image)).data.text);
    this.queue = job.catch(() => undefined);
    return job;
  }
  async onModuleDestroy() { await (await this.worker?.catch(() => undefined))?.terminate(); }
}
