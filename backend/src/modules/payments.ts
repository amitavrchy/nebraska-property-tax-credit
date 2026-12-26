import { BadRequestException, Controller, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { createHmac, randomUUID } from 'crypto';
import type { Request } from 'express';
import { env } from '../app.env';
import { AuditService } from '../platform/audit.service';
import { Actor, CurrentUser, Public, Roles } from '../platform/context';
import { safeEqual } from '../platform/crypto';
import { PrismaService } from '../platform/prisma.service';
import { FilingsService } from './filings.service';

/** Stripe signs "timestamp.body". Old timestamps are refused so a captured call cannot be replayed. */
export function verifyStripe(raw: Buffer, header: string, secret: string, now = Date.now() / 1000) {
  const parts = header.split(',').map((p) => p.split('=') as [string, string]);
  const t = parts.find(([k]) => k === 't')?.[1];
  if (!t || Math.abs(now - Number(t)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  return parts.some(([k, v]) => k === 'v1' && safeEqual(v, expected));
}

@Injectable()
export class PaymentsService {
  constructor(private db: PrismaService, private filings: FilingsService, private audit: AuditService) {}

  async checkoutFiling(a: Actor, id: string) {
    const f = await this.filings.find(a, id);
    if (f.paidAt) throw new BadRequestException('This filing is already paid');
    if (!this.filings.view(f).window.formAvailable) throw new BadRequestException('The state has not published this form yet, so there is nothing to pay for');
    return this.checkout({ kind: 'filing', filingId: id, amountCents: env.FILING_FEE_CENTS, label: `Form ${f.formType} ${f.taxYear}`, back: `/filings/${id}` });
  }
  checkoutPlan(a: Actor) { return this.checkout({ kind: 'cpa_plan', orgId: a.orgId!, amountCents: env.CPA_PLAN_CENTS, label: 'CPA plan, one year', back: '/cpa' }); }

  private async checkout(o: { kind: string; filingId?: string; orgId?: string; amountCents: number; label: string; back: string }) {
    const id = randomUUID();
    let ref = `sim_${id}`, url = `${env.PUBLIC_WEB_URL}/checkout/${id}`;
    if (env.PAYMENTS === 'stripe') {
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': id },
        body: new URLSearchParams({ mode: 'payment', client_reference_id: id, success_url: `${env.PUBLIC_WEB_URL}${o.back}?paid=1`, cancel_url: `${env.PUBLIC_WEB_URL}${o.back}`, 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(o.amountCents), 'line_items[0][price_data][product_data][name]': o.label }) });
      if (!r.ok) throw new BadRequestException('The payment provider is not available. Try again shortly.');
      const s: any = await r.json(); ref = s.id; url = s.url;
    }
    await this.db.payment.create({ data: { id, kind: o.kind, filingId: o.filingId, orgId: o.orgId, provider: env.PAYMENTS, providerRef: ref, amountCents: o.amountCents } });
    return { paymentId: id, url, amountCents: o.amountCents, label: o.label, simulated: env.PAYMENTS === 'simulated' };
  }
  /** Safe to call twice: only the first call finds a pending payment. */
  async complete(where: { providerRef: string }) {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({ where: { ...where, status: 'pending' }, data: { status: 'paid', paidAt: new Date() } });
      const p = await tx.payment.findUnique({ where });
      if (!p) throw new NotFoundException('Payment not found');
      if (claimed.count) {
        if (p.filingId) await tx.filing.update({ where: { id: p.filingId }, data: { paidAt: new Date() } });
        if (p.kind === 'cpa_plan') { const org = await tx.organization.findUniqueOrThrow({ where: { id: p.orgId! } }); const from = org.planUntil && org.planUntil > new Date() ? new Date(org.planUntil) : new Date(); from.setUTCFullYear(from.getUTCFullYear() + 1); await tx.organization.update({ where: { id: org.id }, data: { planUntil: from } }); }
        await this.audit.log(null, 'payment.completed', 'Payment', p.id, { amountCents: p.amountCents, provider: p.provider }, tx, p.orgId);
      }
      return { status: p.status, kind: p.kind, filingId: p.filingId };
    });
  }
  async simulate(a: Actor, id: string) {
    if (env.PAYMENTS !== 'simulated') throw new ForbiddenException('Simulated payments are turned off');
    const p = await this.db.payment.findUnique({ where: { id }, include: { filing: true } });
    if (!p || (p.filingId ? p.filing!.ownerId !== a.id && (!p.filing!.orgId || p.filing!.orgId !== a.orgId) : p.orgId !== a.orgId)) throw new NotFoundException('Payment not found');
    return this.complete({ providerRef: p.providerRef });
  }
}

@Controller('v1')
export class PaymentsController {
  constructor(private pay: PaymentsService) {}
  @Post('filings/:id/checkout') filing(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.pay.checkoutFiling(u, id); }
  @Roles('CPA') @Post('cpa/plan/checkout') plan(@CurrentUser() u: Actor) { return this.pay.checkoutPlan(u); }
  @HttpCode(200) @Post('payments/:id/simulate') simulate(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.pay.simulate(u, id); }
  @Public() @HttpCode(200) @Post('payments/webhook') async webhook(@Req() req: RawBodyRequest<Request>) {
    if (!env.STRIPE_WEBHOOK_SECRET || !req.rawBody || !verifyStripe(req.rawBody, String(req.headers['stripe-signature'] ?? ''), env.STRIPE_WEBHOOK_SECRET)) throw new BadRequestException('Invalid signature');
    const e = JSON.parse(req.rawBody.toString('utf8'));
    if (e.type === 'checkout.session.completed' && e.data.object.payment_status === 'paid') await this.pay.complete({ providerRef: e.data.object.id });
    return { received: true };
  }
}
