import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addQty, compareQty } from '../../common/decimal';

@Injectable()
export class DispatchVerificationService {
  /**
   * Phase 2 boundary: production job cards / verified good quantities are not yet implemented.
   * Returns null until Phase 3/4 supplies an authoritative verified quantity source.
   */
  async getVerifiedDispatchableQty(
    _tx: Prisma.TransactionClient,
    _tenantId: string,
    _orderLineId: string,
  ): Promise<string | null> {
    return null;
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
