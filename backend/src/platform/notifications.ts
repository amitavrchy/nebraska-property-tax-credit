import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Notification, Prisma } from '@prisma/client';
import { env } from '../app.env';
import { decryptText, encryptText } from './crypto';
import { logLine } from './http';
import { PrismaService } from './prisma.service';

export interface Outgoing { channel: 'sms' | 'email'; to: string; subject?: string; body: string }
export interface SendResult { status: 'sent' | 'simulated'; providerId?: string }

/** Without provider credentials messages are marked "simulated" and never leave the machine. */
export async function deliver(m: Outgoing, idempotencyKey?: string): Promise<SendResult> {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = env;
  if (env.NODE_ENV === 'test') return { status: 'simulated' };
  if (m.channel === 'email') return sendEmail(m, idempotencyKey);
  if (!sid || !token || !from) return { status: 'simulated' };
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: m.to, From: from, Body: m.body }),
  });
  const json: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`sms provider returned ${r.status} code ${json.code ?? 'unknown'}`);
  return { status: 'sent', providerId: json.sid };
}

async function sendEmail(m: Outgoing, idempotencyKey?: string): Promise<SendResult> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return { status: 'simulated' };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [m.to], subject: m.subject ?? '', text: m.body }),
  });
  const json: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`email provider returned ${r.status}`);
  return { status: 'sent', providerId: json.id };
}

@Injectable()
export class NotificationService {
  constructor(private db: PrismaService) {}

  /** `dedupeKey` makes scheduling idempotent: planning the same reminder twice stores it once. */
  async queue(m: Outgoing & { template: string; dedupeKey: string; sendAt?: Date; orgId?: string | null; subjectId?: string }, tx: Prisma.TransactionClient = this.db) {
    const r = await tx.notification.createMany({
      data: [{ channel: m.channel, toEnc: encryptText(m.to), subject: m.subject, bodyEnc: encryptText(m.body), template: m.template, dedupeKey: m.dedupeKey, sendAt: m.sendAt ?? new Date(), orgId: m.orgId, subjectId: m.subjectId }],
      skipDuplicates: true,
    });
    return r.count === 1;
  }
  view(n: Notification) {
    return { id: n.id, channel: n.channel, template: n.template, subject: n.subject, body: decryptText(n.bodyEnc), status: n.status, sendAt: n.sendAt, sentAt: n.sentAt, attempts: n.attempts };
  }
  @Cron(CronExpression.EVERY_MINUTE) async tick() { if (env.JOBS_ENABLED) await this.dispatch(); }

  /** Claims due rows with SKIP LOCKED so several API instances can run this without double sending. */
  async dispatch(limit = 50) {
    // Columns hold UTC without a zone, so compare with a UTC value. Plain now() would follow the server's time zone.
    const now = new Date().toISOString().slice(0, -1), stale = new Date(Date.now() - 10 * 60_000).toISOString().slice(0, -1);
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE "Notification" SET status = 'sending', attempts = attempts + 1, "claimedAt" = ${now}::timestamp
      WHERE id IN (SELECT id FROM "Notification"
        WHERE (status = 'queued' AND "sendAt" <= ${now}::timestamp)
           OR (status = 'sending' AND attempts < 4 AND "claimedAt" < ${stale}::timestamp) -- left behind by a crash
        ORDER BY "sendAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED) RETURNING id`;
    let sent = 0, failed = 0;
    for (const { id } of rows) {
      const n = await this.db.notification.findUniqueOrThrow({ where: { id } });
      try {
        const r = await deliver({ channel: n.channel as Outgoing['channel'], to: decryptText(n.toEnc), subject: n.subject ?? undefined, body: decryptText(n.bodyEnc) }, n.id);
        await this.db.notification.update({ where: { id }, data: { status: r.status, providerId: r.providerId, sentAt: new Date() } });
        sent++;
      } catch (e) {
        failed++;
        const retry = n.attempts < 4;
        await this.db.notification.update({ where: { id }, data: { status: retry ? 'queued' : 'failed', lastError: (e as Error).message.slice(0, 200), sendAt: retry ? new Date(Date.now() + 2 ** n.attempts * 60_000) : n.sendAt } });
        logLine('error', 'notification_failed', { id, attempts: n.attempts });
      }
    }
    return { sent, failed };
  }
}
