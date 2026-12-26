import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Filing, Prisma } from '@prisma/client';
import { zipSync } from 'fflate';
import { env } from '../app.env';
import { AuditService } from '../platform/audit.service';
import type { Actor } from '../platform/context';
import { readCsv } from '../platform/csv';
import { addDays, daysBetween, todayIn } from '../platform/dates';
import { FileService } from '../platform/files';
import { NotificationService } from '../platform/notifications';
import { PrismaService } from '../platform/prisma.service';
import { claimWindow, computeCredit, normalizeParcel, RuleError } from '../rules/credit';
import { fillForm, Taxpayer } from '../rules/form-pdf';
import { COUNTIES, county } from '../rules/tax-years';
import type { ClaimYearDto, ClientDto, FilingDto, FilingStatusDto, PropertyDto } from './tax.dto';

export const DISCLAIMER = 'Estimate only. Use the figures from the Nebraska Property Tax Look-up Tool, and confirm with the Department of Revenue before filing.';
const REMIND_DAYS = [60, 30, 7, 1];
/** Turns a rule problem into a 400 with the same message. */
export function ruled<T>(fn: () => T): T { try { return fn(); } catch (e) { if (e instanceof RuleError) throw new BadRequestException(e.message); throw e; } }

@Injectable()
export class FilingsService {
  constructor(private db: PrismaService, private audit: AuditService, private files: FileService, private notes: NotificationService) {}

  estimate(y: ClaimYearDto) {
    return ruled(() => ({ ...computeCredit(y.taxYear, y.lines), window: claimWindow(y.taxYear, y.originalFiledOn, todayIn()) }));
  }
  /** Homeowners see their own filings, a CPA sees the firm's. */
  private scope(a: Actor): Prisma.FilingWhereInput { return a.role === 'SYSTEM_ADMIN' ? {} : a.role === 'CPA' ? { orgId: a.orgId ?? '00000000-0000-0000-0000-000000000000' } : { ownerId: a.id }; }

  async create(a: Actor, dto: FilingDto) {
    const est = this.estimate(dto);
    if (!est.window.open) throw new BadRequestException(est.window.note);
    if (dto.clientId && !(await this.db.cpaClient.findFirst({ where: { id: dto.clientId, orgId: a.orgId ?? undefined } }) && a.role === 'CPA')) throw new NotFoundException('Client not found');
    return this.db.$transaction(async (tx) => {
      const f = await tx.filing.create({ data: this.data(a, dto, est) });
      await this.audit.log(a, 'filing.created', 'Filing', f.id, { taxYear: f.taxYear, formType: f.formType }, tx);
      return this.view(f);
    });
  }
  private data(a: Actor, dto: FilingDto, est: ReturnType<FilingsService['estimate']>): Prisma.FilingUncheckedCreateInput {
    const t = dto.taxpayer;
    return { ownerId: a.id, orgId: a.role === 'CPA' ? a.orgId : null, clientId: dto.clientId, taxYear: dto.taxYear, formType: est.window.formType, originalFiledOn: dto.originalFiledOn, claimBy: est.window.claimBy,
      taxpayerName: `${t.firstName} ${t.lastName}`, taxpayer: { ...t }, lines: est.lines, schoolCredit: est.schoolCredit, collegeCredit: est.collegeCredit, totalCredit: est.totalCredit, rulesVersion: est.rulesVersion };
  }
  view(f: Filing) {
    const w = claimWindow(f.taxYear, f.originalFiledOn, todayIn());
    return { ...f, window: w, daysLeft: f.claimBy ? daysBetween(todayIn(), f.claimBy) : null, disclaimer: DISCLAIMER };
  }
  async list(a: Actor, q: { status?: string; search?: string; page?: number }) {
    const where: Prisma.FilingWhereInput = { ...this.scope(a), ...(q.status ? { status: q.status } : {}), ...(q.search ? { taxpayerName: { contains: q.search, mode: 'insensitive' } } : {}) };
    const take = 50, skip = (Math.max(1, q.page ?? 1) - 1) * take;
    const [items, total] = await Promise.all([this.db.filing.findMany({ where, orderBy: [{ claimBy: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], take, skip }), this.db.filing.count({ where })]);
    return { items: items.map((f) => this.view(f)), total };
  }
  async find(a: Actor, id: string) {
    const f = await this.db.filing.findFirst({ where: { id, ...this.scope(a) } });
    if (!f) throw new NotFoundException('Filing not found');
    return f;
  }
  async update(a: Actor, id: string, dto: FilingDto) {
    const f = await this.find(a, id);
    if (!['draft', 'ready'].includes(f.status)) throw new ConflictException('A submitted filing cannot be edited');
    if (f.paidAt && f.taxYear !== dto.taxYear) throw new ConflictException('This filing is paid for. Create a new one for a different tax year.');
    const est = this.estimate(dto);
    const { ownerId: _o, orgId: _g, clientId: _c, ...data } = this.data(a, dto, est);
    const saved = await this.db.$transaction(async (tx) => {
      // The generated form no longer matches, so it has to be made again.
      const u = await tx.filing.update({ where: { id }, data: { ...data, originalFiledOn: dto.originalFiledOn ?? null, status: 'draft', formFileId: null } });
      await this.audit.log(a, 'filing.updated', 'Filing', id, undefined, tx);
      return u;
    });
    if (f.formFileId) await this.files.remove(f.formFileId);
    return this.view(saved);
  }
  async remove(a: Actor, id: string) {
    const f = await this.find(a, id);
    if (f.paidAt || !['draft', 'ready'].includes(f.status)) throw new ConflictException('Paid or submitted filings are kept for your records');
    await this.db.$transaction(async (tx) => { await tx.payment.deleteMany({ where: { filingId: id, status: 'pending' } }); await tx.filing.delete({ where: { id } }); await this.audit.log(a, 'filing.deleted', 'Filing', id, undefined, tx); });
    if (f.formFileId) await this.files.remove(f.formFileId);
  }

  private async mayGenerate(a: Actor, f: Filing) {
    if (f.paidAt) return true;
    if (!f.orgId) return false;
    const org = await this.db.organization.findUnique({ where: { id: f.orgId } });
    return !!org?.planUntil && org.planUntil > new Date();
  }
  private async buildForm(f: Filing) {
    const w = claimWindow(f.taxYear, f.originalFiledOn, todayIn());
    if (!w.formAvailable) throw new ConflictException(w.note);
    const computed = ruled(() => computeCredit(f.taxYear, f.lines as any));
    return Buffer.from(await fillForm(f.formType as 'PTC' | 'PTCX', computed, f.taxpayer as unknown as Taxpayer, f.returnType));
  }
  async generate(a: Actor, id: string) {
    const f = await this.find(a, id);
    if (f.formFileId) return { url: this.files.signedUrl(f.formFileId), filing: this.view(f) };
    if (!(await this.mayGenerate(a, f))) throw new HttpException({ message: f.orgId ? 'Your firm needs an active plan to generate forms' : 'Pay the filing fee to generate your form', code: 'payment_required' }, 402);
    const file = await this.files.save({ orgId: f.orgId, userId: f.ownerId }, `Form-${f.formType}-${f.taxYear}.pdf`, await this.buildForm(f));
    const u = await this.db.$transaction(async (tx) => {
      await this.audit.log(a, 'filing.form_generated', 'Filing', id, undefined, tx);
      return tx.filing.update({ where: { id }, data: { formFileId: file.id, status: f.status === 'draft' ? 'ready' : f.status } });
    });
    return { url: this.files.signedUrl(file.id), filing: this.view(u) };
  }
  async setStatus(a: Actor, id: string, dto: FilingStatusDto) {
    const f = await this.find(a, id);
    const allowed: Record<string, string[]> = { ready: ['submitted'], submitted: ['accepted', 'rejected'], rejected: ['submitted'] };
    if (!allowed[f.status]?.includes(dto.status)) throw new ConflictException(f.status === 'draft' ? 'Generate the form before marking it as sent' : `A ${f.status} filing cannot become ${dto.status}`);
    const today = todayIn();
    if (dto.submittedOn && dto.submittedOn > today) throw new BadRequestException('The date cannot be in the future');
    return this.db.$transaction(async (tx) => {
      const u = await tx.filing.update({ where: { id }, data: { status: dto.status, submissionNote: dto.note, ...(dto.status === 'submitted' ? { submittedOn: dto.submittedOn ?? today } : {}) } });
      await tx.notification.deleteMany({ where: { subjectId: id, status: 'queued' } });
      await this.audit.log(a, `filing.${dto.status}`, 'Filing', id, undefined, tx);
      return this.view(u);
    });
  }

  // Properties
  properties(a: Actor) { return this.db.property.findMany({ where: a.role === 'CPA' ? { client: { orgId: a.orgId! } } : { ownerId: a.id }, orderBy: { createdAt: 'desc' } }); }
  addProperty(a: Actor, dto: PropertyDto) { return this.db.property.create({ data: { ...dto, parcelId: ruled(() => normalizeParcel(dto.countyNumber, dto.parcelId)), ownerId: a.id } }); }
  async removeProperty(a: Actor, id: string) { if (!(await this.db.property.deleteMany({ where: { id, ownerId: a.id } })).count) throw new NotFoundException('Property not found'); }

  // CPA
  clients(a: Actor, search?: string) {
    return this.db.cpaClient.findMany({ where: { orgId: a.orgId!, ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}) }, orderBy: { name: 'asc' }, take: 200, include: { _count: { select: { filings: true } } } });
  }
  addClient(a: Actor, dto: ClientDto) { return this.db.cpaClient.create({ data: { ...dto, orgId: a.orgId! } }); }

  /**
   * One row per parcel. Rows that share a client and tax year become one filing.
   * Nothing is saved unless `commit` is set and every row is valid.
   */
  async importCsv(a: Actor, buf: Buffer, commit: boolean) {
    const rows = readCsv(buf, ['first_name', 'last_name', 'address', 'city', 'state', 'zip', 'tax_year', 'county', 'parcel_id', 'college_tax']);
    const errors: { row: number; message: string }[] = [];
    const groups = new Map<string, { rows: number[]; dto: FilingDto; email?: string; reference?: string }>();
    const num = (v: string | undefined) => { const n = Number(String(v ?? '').replace(/[$,\s]/g, '')); if (!Number.isFinite(n) || n < 0) throw new RuleError('Amounts must be positive numbers'); return n; };
    rows.forEach((r, i) => {
      const row = i + 2;
      try {
        const c = COUNTIES.find((x) => x.name.toLowerCase() === r.county.toLowerCase().replace(/ county$/, '') || String(x.number) === r.county);
        if (!c) throw new RuleError(`Unknown county "${r.county.slice(0, 40)}"`);
        if (!r.first_name || !r.last_name || !r.address || !r.city) throw new RuleError('Name and mailing address are required');
        if (!/^[A-Za-z]{2}$/.test(r.state) || !/^\d{5}(-\d{4})?$/.test(r.zip)) throw new RuleError('State or ZIP code is not valid');
        const year = Number(r.tax_year);
        const line = { propertyTaxYear: Number(r.property_tax_year || year - 1), countyNumber: c.number, parcelId: r.parcel_id, schoolTax: num(r.school_tax), collegeTax: num(r.college_tax) };
        const key = [r.reference || `${r.first_name} ${r.last_name} ${r.zip}`, year, r.original_filed_on ?? ''].join('|').toLowerCase();
        const g = groups.get(key) ?? { rows: [], email: r.email || undefined, reference: r.reference || undefined, dto: { taxYear: year, originalFiledOn: r.original_filed_on || undefined, lines: [], taxpayer: { firstName: r.first_name, lastName: r.last_name, spouseFirstName: r.spouse_first_name || undefined, spouseLastName: r.spouse_last_name || undefined, address: r.address, city: r.city, state: r.state.toUpperCase(), zip: r.zip } } as FilingDto };
        computeCredit(year, [line]); g.dto.lines.push(line); g.rows.push(row); groups.set(key, g);
      } catch (e) { if (!(e instanceof RuleError)) throw e; errors.push({ row, message: e.message }); }
    });
    const filings: { rows: number[]; name: string; taxYear: number; formType: string; claimBy: string | null; totalCredit: number }[] = [];
    const ready: { g: (typeof groups extends Map<string, infer V> ? V : never); est: ReturnType<FilingsService['estimate']> }[] = [];
    for (const g of groups.values()) {
      try {
        const est = this.estimate(g.dto);
        if (!est.window.open) throw new BadRequestException(est.window.note);
        ready.push({ g, est });
        filings.push({ rows: g.rows, name: `${g.dto.taxpayer.firstName} ${g.dto.taxpayer.lastName}`, taxYear: g.dto.taxYear, formType: est.window.formType, claimBy: est.window.claimBy, totalCredit: est.totalCredit });
      } catch (e) { if (!(e instanceof BadRequestException)) throw e; errors.push({ row: g.rows[0], message: e.message }); }
    }
    errors.sort((x, y) => x.row - y.row);
    const summary = { rows: rows.length, filings, errors, totalCredit: filings.reduce((s, f) => s + f.totalCredit, 0), committed: false };
    if (!commit || errors.length) return summary;
    await this.db.$transaction(async (tx) => {
      const ids = new Map<string, string>();
      for (const { g, est } of ready) {
        const name = `${g.dto.taxpayer.firstName} ${g.dto.taxpayer.lastName}`, who = (g.reference ?? `${name}|${g.dto.taxpayer.zip}`).toLowerCase();
        if (!ids.has(who)) {
          const old = await tx.cpaClient.findFirst({ where: { orgId: a.orgId!, name, reference: g.reference ?? null } });
          ids.set(who, (old ?? await tx.cpaClient.create({ data: { orgId: a.orgId!, name, email: g.email, reference: g.reference } })).id);
        }
        await tx.filing.create({ data: { ...this.data(a, g.dto, est), clientId: ids.get(who) } });
      }
      await this.audit.log(a, 'cpa.import', 'Filing', null, { filings: ready.length, rows: rows.length }, tx);
    }, { timeout: 60_000 });
    return { ...summary, committed: true };
  }
  async batchZip(a: Actor, ids: string[]) {
    const list = await this.db.filing.findMany({ where: { id: { in: ids }, ...this.scope(a) }, orderBy: { taxpayerName: 'asc' } });
    if (list.length !== new Set(ids).size) throw new NotFoundException('One or more filings were not found');
    if (!(await this.mayGenerate(a, list[0]))) throw new HttpException({ message: 'Your firm needs an active plan to generate forms', code: 'payment_required' }, 402);
    const out: Record<string, Uint8Array> = {};
    for (const [i, f] of list.entries()) out[`${String(i + 1).padStart(3, '0')}-${f.taxpayerName.replace(/[^\w]+/g, '-')}-${f.formType}-${f.taxYear}.pdf`] = await this.buildForm(f);
    await this.audit.log(a, 'cpa.batch_forms', 'Filing', null, { count: list.length });
    return Buffer.from(zipSync(out, { level: 6 }));
  }

  // Reminders
  @Cron('0 14 * * *') async daily() { if (env.JOBS_ENABLED) await this.planReminders(); }
  async planReminders(today = todayIn()) {
    const due = await this.db.filing.findMany({ where: { status: { in: ['draft', 'ready'] }, claimBy: { in: REMIND_DAYS.map((d) => addDays(today, d)) }, owner: { email: { not: null }, disabledAt: null } }, include: { owner: { select: { email: true, name: true } } } });
    let queued = 0;
    for (const f of due) {
      const days = daysBetween(today, f.claimBy!);
      if (await this.notes.queue({ channel: 'email', to: f.owner.email!, subject: `${days} ${days === 1 ? 'day' : 'days'} left to claim your ${f.taxYear} property tax credit`, template: 'filing.deadline', dedupeKey: `filing:${f.id}:${f.claimBy}:${days}`, orgId: f.orgId, subjectId: f.id,
        body: `The estimated $${f.totalCredit.toLocaleString('en-US')} credit for ${f.taxpayerName} must be claimed by ${f.claimBy}. Finish it here: ${env.PUBLIC_WEB_URL}/filings/${f.id}` })) queued++;
    }
    return queued;
  }
  countyName(n: number) { return county(n)?.name; }
}
