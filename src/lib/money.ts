/**
 * Money is always handled as integer paise. Never use floating point rupees for arithmetic.
 */

export type Paise = number;

/** Convert an integer/decimal rupee amount (max 2 decimals) to integer paise without float drift. */
export function rupeesToPaise(rupees: number | string): Paise {
  const s = typeof rupees === "number" ? rupees.toFixed(2) : rupees.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Invalid rupee amount: ${rupees}`);
  const negative = s.startsWith("-");
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return negative ? -paise : paise;
}

export function paiseToRupees(paise: Paise): number {
  return paise / 100;
}

/**
 * Integer division rounded half-up (away from zero for the .5 case on positive numbers).
 * Used for GST and fractional kW amounts. Inputs must be non-negative safe integers.
 */
export function divRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new Error("divRoundHalfUp requires safe integers and a positive denominator");
  }
  if (numerator < 0) return -divRoundHalfUp(-numerator, denominator);
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

/** GST in paise, half-up to the paisa. gstBps = basis points (18% = 1800). */
export function gstPaise(subtotal: Paise, gstBps: number): Paise {
  return divRoundHalfUp(subtotal * gstBps, 10000);
}

const inrFormatter = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

export function formatINR(paise: Paise): string {
  return inrFormatter.format(paise / 100);
}

/** Plain number string with 2 decimals, for spreadsheets/PDF tables. */
export function paiseToFixed(paise: Paise): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
