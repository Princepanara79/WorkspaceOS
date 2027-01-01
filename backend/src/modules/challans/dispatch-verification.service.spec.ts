import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { DispatchVerificationService } from './dispatch-verification.service';

describe('DispatchVerificationService', () => {
  const service = new DispatchVerificationService();

  it('blocks outward posting when verifiedDispatchableQty is null (Phase 2 boundary)', () => {
    expect(() =>
      service.validateDispatchLimits({
        orderedQty: '100.0000',
        previouslyDispatchedQty: '0.0000',
        newDispatchQty: '45.0000',
        verifiedDispatchableQty: null,
      }),
    ).toThrow(ConflictException);
  });

  it('tracks partial and full dispatch accurately when verified quantity exists', () => {
    const first = service.validateDispatchLimits({
      orderedQty: '100.0000',
      previouslyDispatchedQty: '0.0000',
      newDispatchQty: '45.0000',
      verifiedDispatchableQty: '100.0000',
    });
    expect(first).toEqual({ totalDispatched: '45.0000', fullyDispatched: false });

    const second = service.validateDispatchLimits({
      orderedQty: '100.0000',
      previouslyDispatchedQty: '45.0000',
      newDispatchQty: '55.0000',
      verifiedDispatchableQty: '100.0000',
    });
    expect(second).toEqual({ totalDispatched: '100.0000', fullyDispatched: true });
  });

  it('rejects dispatch exceeding ordered or verified quantity', () => {
    expect(() =>
      service.validateDispatchLimits({
        orderedQty: '100.0000',
        previouslyDispatchedQty: '60.0000',
        newDispatchQty: '45.0000',
        verifiedDispatchableQty: '100.0000',
      }),
    ).toThrow(ConflictException);
  });
});
