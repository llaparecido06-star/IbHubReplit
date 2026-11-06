// 8 decimal places internally; assessment amounts round half-up once to cents.
// BigInt arithmetic is shared unchanged by Hermes and browsers. No binary-float tax math.
const SCALE = 100_000_000n;
function rounded(n: bigint, d: bigint): bigint {
  if (d <= 0n) throw new Error("Denominador inválido.");
  return n < 0n ? -rounded(-n, d) : (n + d / 2n) / d;
}
export class Decimal {
  readonly units: bigint;
  private constructor(units: bigint) { this.units = units; }
  static from(raw: string): Decimal {
    if (!/^\d+(?:\.\d{1,8})?$/.test(raw)) throw new Error("Decimal não canônico.");
    const [whole, fraction = ""] = raw.split(".");
    return new Decimal(BigInt(whole) * SCALE + BigInt(fraction.padEnd(8, "0")));
  }
  static zero(): Decimal { return new Decimal(0n); }
  add(other: Decimal): Decimal { return new Decimal(this.units + other.units); }
  sub(other: Decimal): Decimal { return new Decimal(this.units - other.units); }
  mul(other: Decimal): Decimal { return new Decimal(rounded(this.units * other.units, SCALE)); }
  div(other: Decimal): Decimal { return new Decimal(rounded(this.units * SCALE, other.units)); }
  pct(rate: Decimal): Decimal { return this.mul(rate).div(Decimal.from("100")); }
  cents(): Decimal { return new Decimal(rounded(this.units, 1_000_000n) * 1_000_000n); }
  number(): number {
    // Keep cents distinguishable after conversion, not merely the integer part.
    const presentationLimit = 1_000_000_000_000n * SCALE;
    if (this.units > presentationLimit || this.units < -presentationLimit) throw new Error("Total fora do limite monetário.");
    return Number(this.units) / Number(SCALE);
  }
  positive(): boolean { return this.units > 0n; }
}
export const zero = Decimal.zero();
export const one = Decimal.from("1");
export const sum = (values: Decimal[]): Decimal => values.reduce((a, b) => a.add(b), zero);
