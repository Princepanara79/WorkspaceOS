import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addQty, compareQty } from '../../common/decimal';

@Injectable()
export class DispatchVerificationService {
  /**
   * Authoritative Phase 3 dispatchable quantity:
   * Sum of verified accepted_qty on the final non-cancelled operation of each
   * non-cancelled job card linked to this order line.
   * Returns null (fail-closed) when no verified final-operation quantity exists.
   */
  async getVerifiedDispatchableQty(
    tx: Prisma.TransactionClient,
    tenantId: string,
    orderLineId: string,
  ): Promise<string | null> {
    const jobCards = await tx.jobCard.findMany({
      where: {
        tenantId,
        orderLineId,
        status: { not: 'cancelled' },
      },
      include: {
        operations: {
          where: { status: { not: 'cancelled' } },
          orderBy: { sequenceNumber: 'asc' },
          select: { id: true },
        },
      },
    });

    const finalOpIds = jobCards
      .map((jc) => jc.operations[jc.operations.length - 1]?.id)
      .filter((id): id is string => Boolean(id));

    if (finalOpIds.length === 0) {
      return null;
    }

    const verifiedRecords = await tx.inspectionRecord.findMany({
      where: {
        tenantId,
        operationId: { in: finalOpIds },
        isVerified: true,
        productionLog: { isReversed: false },
      },
      select: { acceptedQty: true },
    });

    if (verifiedRecords.length === 0) {
      return null;
    }

    const total = addQty(verifiedRecords.map((r) => r.acceptedQty.toFixed(4)));
    return compareQty(total, '0.0000') > 0 ? total : null;
  }

  validateDispatchLimits(params: {
    orderedQty: string;
    previouslyDispatchedQty: string;
    newDispatchQty: string;
    verifiedDispatchableQty: string | null;
  }): { totalDispatched: string; fullyDispatched: boolean } {
    if (params.verifiedDispatchableQty === null) {
      throw new ConflictException({
        code: 'DISPATCH_QUANTITY_NOT_VERIFIED',
        message:
          'Outward challan posting requires verified production good quantity (available once production tracking is active). You may save and print this outward challan as a draft.',
      });
    }

    const totalDispatched = addQty([params.previouslyDispatchedQty, params.newDispatchQty]);
    if (compareQty(totalDispatched, params.verifiedDispatchableQty) > 0) {
      throw new ConflictException({
        code: 'DISPATCH_EXCEEDS_VERIFIED_QUANTITY',
        message: `Dispatch total (${totalDispatched}) exceeds verified dispatchable quantity (${params.verifiedDispatchableQty})`,
      });
    }
    if (compareQty(totalDispatched, params.orderedQty) > 0) {
      throw new ConflictException({
        code: 'DISPATCH_EXCEEDS_ORDERED_QUANTITY',
        message: `Dispatch total (${totalDispatched}) exceeds ordered quantity (${params.orderedQty})`,
      });
    }

    return {
      totalDispatched,
      fullyDispatched: compareQty(totalDispatched, params.orderedQty) === 0,
    };
  }
}
