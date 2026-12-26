import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { env } from '../app.env';
import { DEMO_ACCOUNTS } from '../app.roles';
import { AuditService } from '../platform/audit.service';
import { Actor, CurrentUser, Public, Roles } from '../platform/context';
import { verifyPassword } from '../platform/crypto';
import { todayIn } from '../platform/dates';
import { FileService, MAX_FILE_BYTES } from '../platform/files';
import { logLine } from '../platform/http';
import { OcrService } from '../platform/ocr';
import { PrismaService } from '../platform/prisma.service';
import { screenHomestead } from '../rules/homestead';
import { readStatement } from '../rules/statement';
import { BILL_CREDITS, COUNTIES, HOMESTEAD, RULES_VERSION, TAX_YEARS } from '../rules/tax-years';
import { DISCLAIMER, FilingsService } from './filings.service';
import { BatchFormsDto, ClientDto, DeleteAccountDto, EstimateDto, FilingDto, FilingStatusDto, HomesteadDto, PropertyDto } from './tax.dto';

const upload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }));

/** Free tools. No account needed. */
@Controller('v1')
@Public()
export class PublicTaxController {
  constructor(private filings: FilingsService) {}
  @Get('rules') rules() { return { version: RULES_VERSION, taxYears: TAX_YEARS, billCredits: BILL_CREDITS, homestead: { tableYear: HOMESTEAD.tableYear, source: HOMESTEAD.source, guide: HOMESTEAD.guide }, fees: { filingCents: env.FILING_FEE_CENTS, cpaPlanCents: env.CPA_PLAN_CENTS }, lookupTool: 'https://ndr-1107parcel.ne.gov/parcellookup/faces/search.xhtml' }; }
  @Get('counties') counties() { return COUNTIES; }
  @HttpCode(200) @Post('estimates') estimate(@Body() dto: EstimateDto) {
    const years = dto.years.map((y) => this.filings.estimate(y));
    return { years, claimable: years.filter((y) => y.window.open && !y.preliminary).reduce((s, y) => s + y.totalCredit, 0), disclaimer: DISCLAIMER };
  }
  @HttpCode(200) @Post('homestead/screen') homestead(@Body() dto: HomesteadDto) { return { ...screenHomestead(dto, todayIn()), disclaimer: 'Screening only. Your county assessor and the Department of Revenue make the decision.' }; }
}

@Controller('v1')
@Roles('HOMEOWNER', 'CPA')
export class FilingsController {
  constructor(private filings: FilingsService) {}
  @Get('filings') list(@CurrentUser() u: Actor, @Query('status') status?: string, @Query('search') search?: string, @Query('page') page?: string) { return this.filings.list(u, { status, search, page: Number(page) || 1 }); }
  @Post('filings') create(@CurrentUser() u: Actor, @Body() dto: FilingDto) { return this.filings.create(u, dto); }
  @Get('filings/:id') async get(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.filings.view(await this.filings.find(u, id)); }
  @Put('filings/:id') update(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FilingDto) { return this.filings.update(u, id, dto); }
  @HttpCode(204) @Delete('filings/:id') remove(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.filings.remove(u, id); }
  @HttpCode(200) @Post('filings/:id/form') form(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.filings.generate(u, id); }
  @Patch('filings/:id/status') status(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FilingStatusDto) { return this.filings.setStatus(u, id, dto); }
  @Get('properties') properties(@CurrentUser() u: Actor) { return this.filings.properties(u); }
  @Post('properties') addProperty(@CurrentUser() u: Actor, @Body() dto: PropertyDto) { return this.filings.addProperty(u, dto); }
  @HttpCode(204) @Delete('properties/:id') removeProperty(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.filings.removeProperty(u, id); }
}

@Controller('v1/cpa')
@Roles('CPA')
export class CpaController {
  constructor(private filings: FilingsService, private db: PrismaService) {}
  @Get('summary') async summary(@CurrentUser() u: Actor) {
    const [org, clients, byStatus] = await Promise.all([this.db.organization.findUniqueOrThrow({ where: { id: u.orgId! } }), this.db.cpaClient.count({ where: { orgId: u.orgId! } }), this.db.filing.groupBy({ by: ['status'], where: { orgId: u.orgId! }, _count: true, _sum: { totalCredit: true } })]);
    return { firm: org.name, planUntil: org.planUntil, clients, byStatus: byStatus.map((s) => ({ status: s.status, count: s._count, credit: s._sum.totalCredit ?? 0 })) };
  }
  @Get('clients') clients(@CurrentUser() u: Actor, @Query('search') search?: string) { return this.filings.clients(u, search); }
  @Post('clients') addClient(@CurrentUser() u: Actor, @Body() dto: ClientDto) { return this.filings.addClient(u, dto); }
  @HttpCode(200) @Post('import') @upload() import(@CurrentUser() u: Actor, @UploadedFile() file: Express.Multer.File, @Query('commit') commit?: string) {
    if (!file) throw new BadRequestException('Choose a CSV file');
    return this.filings.importCsv(u, file.buffer, commit === 'true');
  }
  @HttpCode(200) @Post('forms') async forms(@CurrentUser() u: Actor, @Body() dto: BatchFormsDto, @Res() res: Response) {
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="property-tax-forms.zip"' }).send(await this.filings.batchZip(u, dto.filingIds));
  }
}

@Controller('v1/documents')
@Roles('HOMEOWNER', 'CPA')
export class DocumentsController {
  constructor(private db: PrismaService, private files: FileService, private ocr: OcrService) {}
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post() @upload() async add(@CurrentUser() u: Actor, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose a file to upload');
    const saved = await this.files.save({ orgId: u.orgId, userId: u.id }, file.originalname, file.buffer);
    const isImage = saved.mime.startsWith('image/');
    const doc = await this.db.document.create({ data: { ownerId: u.id, fileId: saved.id, kind: 'tax_statement', ocrStatus: isImage ? 'pending' : 'manual' } });
    if (isImage) void this.scan(doc.id, file.buffer);
    return doc;
  }
  private async scan(id: string, image: Buffer) {
    try { await this.db.document.update({ where: { id }, data: { ocrStatus: 'done', extracted: readStatement(await this.ocr.read(image)) } }); }
    catch { logLine('error', 'ocr_failed', { id }); await this.db.document.updateMany({ where: { id }, data: { ocrStatus: 'failed' } }).catch(() => {}); }
  }
  @Get() list(@CurrentUser() u: Actor) { return this.db.document.findMany({ where: { ownerId: u.id }, orderBy: { createdAt: 'desc' }, take: 100 }); }
  @Get(':id') async get(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.db.document.findFirst({ where: { id, ownerId: u.id } });
    if (!d) throw new NotFoundException('Document not found');
    return { ...d, url: this.files.signedUrl(d.fileId) };
  }
  @HttpCode(204) @Delete(':id') async remove(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.db.document.findFirst({ where: { id, ownerId: u.id } });
    if (!d) throw new NotFoundException('Document not found');
    await this.db.document.delete({ where: { id } }); await this.files.remove(d.fileId);
  }
}

@Controller('v1/account')
export class AccountController {
  constructor(private db: PrismaService, private files: FileService, private audit: AuditService) {}
  @Get('export') async export(@CurrentUser() u: Actor) {
    const [user, properties, filings, documents] = await Promise.all([this.db.user.findUnique({ where: { id: u.id }, select: { email: true, name: true, createdAt: true } }), this.db.property.findMany({ where: { ownerId: u.id } }), this.db.filing.findMany({ where: { ownerId: u.id }, include: { payments: true } }), this.db.document.findMany({ where: { ownerId: u.id } })]);
    return { exportedAt: new Date(), user, properties, filings, documents };
  }
  /** Removes a homeowner's data. Payment rows stay, without a link to the person, for accounting. */
  @Roles('HOMEOWNER') @HttpCode(204) @Post('delete') async remove(@CurrentUser() u: Actor, @Body() dto: DeleteAccountDto) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: u.id } });
    // The next visitor needs it.
    if (env.DEMO && DEMO_ACCOUNTS.some((d) => d.email === user.email)) throw new BadRequestException('The demo account cannot be deleted. An account you create yourself can.');
    if (!(await verifyPassword(dto.password, user.passwordHash))) throw new BadRequestException('Password is incorrect');
    const files = await this.db.storedFile.findMany({ where: { ownerId: u.id }, select: { id: true } });
    await this.db.$transaction(async (tx) => {
      const ids = (await tx.filing.findMany({ where: { ownerId: u.id }, select: { id: true } })).map((f) => f.id);
      await tx.notification.deleteMany({ where: { subjectId: { in: ids } } });
      await tx.payment.updateMany({ where: { filingId: { in: ids } }, data: { filingId: null } });
      await tx.filing.deleteMany({ where: { ownerId: u.id } }); await tx.document.deleteMany({ where: { ownerId: u.id } });
      await tx.user.delete({ where: { id: u.id } });
      await this.audit.log(null, 'account.deleted', 'User', u.id, undefined, tx);
    });
    for (const f of files) await this.files.remove(f.id);
  }
}

@Controller('v1/admin')
@Roles('SYSTEM_ADMIN')
export class AdminController {
  constructor(private db: PrismaService, private filings: FilingsService) {}
  @Get('overview') async overview() {
    const [users, byStatus, paid, messages] = await Promise.all([this.db.user.groupBy({ by: ['role'], _count: true }), this.db.filing.groupBy({ by: ['status'], _count: true, _sum: { totalCredit: true } }), this.db.payment.aggregate({ where: { status: 'paid' }, _count: true, _sum: { amountCents: true } }), this.db.notification.groupBy({ by: ['status'], _count: true })]);
    return { users: users.map((x) => ({ role: x.role, count: x._count })), filings: byStatus.map((x) => ({ status: x.status, count: x._count, credit: x._sum.totalCredit ?? 0 })), payments: { count: paid._count, cents: paid._sum.amountCents ?? 0, provider: env.PAYMENTS }, messages: messages.map((x) => ({ status: x.status, count: x._count })) };
  }
  @Get('filings') list(@CurrentUser() u: Actor, @Query('status') status?: string, @Query('search') search?: string, @Query('page') page?: string) { return this.filings.list(u, { status, search, page: Number(page) || 1 }); }
  @Get('audit') async auditLog() { return (await this.db.auditLog.findMany({ orderBy: { id: 'desc' }, take: 200 })).map((r) => ({ ...r, id: String(r.id) })); }
}
