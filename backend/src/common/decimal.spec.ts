import { describe, expect, it } from 'vitest';
import { addMoney, addQty, compareQty, multiplyQtyByRate, subtractQty } from './decimal';

describe('decimal helper (BigInt exact arithmetic)', () => {
  it('computes qty * rate with half-up rounding to 2 decimals without float drift', () => {
    expect(multiplyQtyByRate('100.0000', '280.00')).toBe('28000.00');
    expect(multiplyQtyByRate('0.1000', '0.20')).toBe('0.02');
    expect(multiplyQtyByRate('3.3333', '10.00')).toBe('33.33');
    expect(multiplyQtyByRate('1.0050', '1.00')).toBe('1.01');
  });

  it('adds money and quantities accurately', () => {
    expect(addMoney(['19.99', '0.01', '100.50'])).toBe('120.50');
    expect(addQty(['45.0000', '55.0000'])).toBe('100.0000');
    expect(subtractQty('100.0000', '45.0000')).toBe('55.0000');
    expect(compareQty('100.0001', '100.0000')).toBe(1);
  });
});
