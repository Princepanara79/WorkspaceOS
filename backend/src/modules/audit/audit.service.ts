import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface AuditEntryInput {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  requestId?: string;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'tokenHash',
  'secret',
  'accessToken',
  'refreshToken',
]);

function sanitizeJson(
  obj: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | undefined {
  if (!obj) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean as Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  async logInTx(tx: Prisma.TransactionClient, input: AuditEntryInput): Promise<void> {
    await tx.auditLog.create({
      data: {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        before: sanitizeJson(input.before),
        after: sanitizeJson(input.after),
        requestId: input.requestId ?? null,
        createdBy: input.actorUserId,
      },
    });
  }
}
