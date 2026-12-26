import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Actor } from './context';
import { PrismaService } from './prisma.service';

@Injectable()
export class AuditService {
  constructor(private db: PrismaService) {}
  /** Pass the transaction client so a change and its audit row commit together. `detail` must not hold personal data. */
  log(actor: Actor | null, action: string, entity: string, entityId: string | null, detail?: Prisma.InputJsonValue, tx: Prisma.TransactionClient = this.db, orgId?: string | null) {
    return tx.auditLog.create({ data: { actorId: actor?.id, actorRole: actor?.role, orgId: orgId ?? actor?.orgId, action, entity, entityId, detail } });
  }
}
