import { formatNumber } from "./formatNumber";

/**
 * Minor-unit money, the way SplitSmart stores it.
 *
 * SplitSmart holds every amount as an integer in minor units paired with a
 * currency code, and `decimal_places` from GET /categories/currencies is the
 * only way back to a display string. It is 0 for JPY/KRW/VND and 3 for
 * KWD/BHD/OMR, so the 2 this app used to hardcode was wrong for those.
 *
 * Conversion is string-based on purpose: multiplying a float by 100 drifts
 * (2838 * 1.15 style errors), and a share that is one minor unit off is
 * rejected outright, because SplitSmart enforces
 * SUM(paid) == SUM(owed) == cost. Same discipline as the server's
 * src/domain/money.ts.
 */

/** Used only when a code is missing from the server's currency table. */
export const FALLBACK_DECIMALS = 2;

export type CurrencyDecimals = Map<string, number>;

export function decimalsFor(
  currencyCode: string,
  decimals: CurrencyDecimals
): number {
  return decimals.get(currencyCode.toUpperCase()) ?? FALLBACK_DECIMALS;
}

/**
 * Decimal amount to integer minor units. Rounds once, via toFixed, so the
 * caller cannot end up with a cost and a set of shares that were rounded
 * differently.
 */
export function toMinor(amount: number, decimals: number): number {
  if (!Number.isFinite(amount)) return 0;
  const fixed = amount.toFixed(decimals);
  const negative = fixed.startsWith("-");
  const [whole, frac = ""] = fixed.replace("-", "").split(".");
  const minor = Number(`${whole}${frac.padEnd(decimals, "0")}`);
  return negative ? -minor : minor;
}

/** Integer minor units to a plain decimal string. */
export function fromMinor(minor: number, decimals: number): string {
  const rounded = Math.round(minor);
  const negative = rounded < 0;
  const digits = String(Math.abs(rounded)).padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  const value =
    decimals > 0 ? `${digits.slice(0, cut)}.${digits.slice(cut)}` : digits;
  return negative ? `-${value}` : value;
}

/** Same, as a number, for the places that still do arithmetic in major units. */
export function fromMinorNumber(minor: number, decimals: number): number {
  return Number(fromMinor(minor, decimals));
}

export function formatMinorAmount(minor: number, decimals: number): string {
  return formatNumber(fromMinor(minor, decimals));
}

/**
 * The server's currency table, as code -> decimal_places. Public endpoint, but
 * the token is sent anyway so every call in this app looks the same.
 */
export async function fetchCurrencyDecimals(
  apiKey: string
): Promise<CurrencyDecimals> {
  const decimals: CurrencyDecimals = new Map();
  try {
    const response = await fetch(`/api/splitsmart/categories/currencies`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    });
    const data = await response.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (data?.currencies ?? []).forEach((c: any) => {
      if (typeof c?.code === "string" && typeof c?.decimal_places === "number") {
        decimals.set(c.code.toUpperCase(), c.decimal_places);
      }
    });
  } catch (e) {
    // A missing table is not fatal: decimalsFor falls back to 2, which is
    // right for most currencies and no worse than the old hardcoded behaviour.
    console.error(e);
  }
  return decimals;
}

/**
 * A decimal amount rendered at its currency's own scale: "2,838" for JPY,
 * "28.38" for USD, "1.005" for KWD. For display only - anything sent to
 * SplitSmart goes as minor units.
 */
export function formatAmount(
  amount: number,
  currencyCode: string,
  decimals: CurrencyDecimals
): string {
  const places = decimalsFor(currencyCode, decimals);
  return formatMinorAmount(toMinor(amount, places), places);
}
