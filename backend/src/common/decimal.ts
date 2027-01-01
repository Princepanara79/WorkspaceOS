/**
 * Exact BigInt-based decimal arithmetic for NUMERIC(14,4) quantities and NUMERIC(14,2) money.
 * Never uses IEEE-754 floating point for financial or quantity calculations.
 */

export function parseScaled(value: string, scale: number): bigint {
  const trimmed = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid decimal value: "${value}"`);
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  if (fracPart.length > scale) {
    throw new Error(`Decimal "${value}" exceeds scale ${scale}`);
  }
  const paddedFrac = fracPart.padEnd(scale, '0');
  const combined = BigInt(`${intPart}${paddedFrac}`);
  return negative ? -combined : combined;
}

export function formatScaled(scaled: bigint, scale: number): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const str = abs.toString().padStart(scale + 1, '0');
  if (scale === 0) {
    return `${negative ? '-' : ''}${str}`;
  }
  const intPart = str.slice(0, -scale);
  const fracPart = str.slice(-scale);
  return `${negative ? '-' : ''}${intPart}.${fracPart}`;
}

/**
 * Multiplies quantity (scale 4) by unitRate (scale 2) and rounds half-up to scale 2 (paise).
 */
export function multiplyQtyByRate(qtyStr: string, rateStr: string): string {
  const qty = parseScaled(qtyStr, 4);
  const rate = parseScaled(rateStr, 2);
  // qty * rate has scale 6; divide by 10_000 with half-up rounding to get scale 2
  const product = qty * rate;
  const divisor = 10_000n;
  const half = divisor / 2n;
  const rounded = product >= 0n ? (product + half) / divisor : (product - half) / divisor;
  return formatScaled(rounded, 2);
}

export function addMoney(values: string[]): string {
  let sum = 0n;
  for (const v of values) {
    sum += parseScaled(v, 2);
  }
  return formatScaled(sum, 2);
}

export function addQty(values: string[]): string {
  let sum = 0n;
  for (const v of values) {
    sum += parseScaled(v, 4);
  }
  return formatScaled(sum, 4);
}

export function subtractQty(a: string, b: string): string {
  return formatScaled(parseScaled(a, 4) - parseScaled(b, 4), 4);
}

export function compareQty(a: string, b: string): number {
  const diff = parseScaled(a, 4) - parseScaled(b, 4);
  if (diff < 0n) return -1;
  if (diff > 0n) return 1;
  return 0;
}
