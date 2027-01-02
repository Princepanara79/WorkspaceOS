import { describe, expect, it } from 'vitest';
import { createProductionLogSchema, inspectProductionLogSchema } from './production.schema';

describe('production.schema', () => {
  it('accepts valid production log payloads and rejects zero-all-quantities or unknown fields', () => {
    const valid = createProductionLogSchema.safeParse({
      grossProducedQty: '100.0000',
      rejectedQty: '0',
      reworkQty: '0',
      clientUpdateId: 'log-key-12345678',
    });
    expect(valid.success).toBe(true);

    const allZero = createProductionLogSchema.safeParse({
      grossProducedQty: '0',
      rejectedQty: '0',
      reworkQty: '0',
      clientUpdateId: 'log-key-12345678',
    });
    expect(allZero.success).toBe(false);

    const extraField = createProductionLogSchema.safeParse({
      grossProducedQty: '10',
      clientUpdateId: 'log-key-12345678',
      tenantId: '00000000-0000-0000-0000-000000000001',
    });
    expect(extraField.success).toBe(false);
  });

  it('validates inspection quantities with up to 4 decimals and rejects negative or zero inspectedQty', () => {
    const ok = inspectProductionLogSchema.safeParse({
      inspectedQty: '40.5000',
      acceptedQty: '30.5000',
      rejectedQty: '5',
      reworkQty: '5',
      result: 'partial',
    });
    expect(ok.success).toBe(true);

    const zeroInspected = inspectProductionLogSchema.safeParse({
      inspectedQty: '0',
      acceptedQty: '0',
      result: 'approved',
    });
    expect(zeroInspected.success).toBe(false);

    const negativeAccepted = inspectProductionLogSchema.safeParse({
      inspectedQty: '10',
      acceptedQty: '-1',
      result: 'approved',
    });
    expect(negativeAccepted.success).toBe(false);
  });
});
