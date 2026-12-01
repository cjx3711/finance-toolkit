import type { BulkExpenseRow } from "./bulkAddTypes";
import type { ToshlExpense } from "../../hooks/useAccounts";
import { formatNumber } from "../../formatNumber";

const ratesCache = new Map<string, number>([["USD", 1]]);

export async function fetchRatesToUSD(
  currencies: string[],
): Promise<Map<string, number>> {
  const requested = new Set(currencies.map((code) => code.toUpperCase()));
  if ([...requested].some((code) => !ratesCache.has(code))) {
    try {
      // Fetch the USD table so an unsupported currency cannot invalidate the others.
      const response = await fetch("https://api.frankfurter.dev/v2/rates?base=USD");
      if (response.ok) {
        const rows: unknown = await response.json();
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (row?.base !== "USD" || typeof row.quote !== "string" ||
                row.quote === "USD" || typeof row.rate !== "number" ||
                !Number.isFinite(row.rate) || row.rate <= 0) continue;
            const usdPerUnit = 1 / row.rate;
            if (Number.isFinite(usdPerUnit)) ratesCache.set(row.quote, usdPerUnit);
          }
        }
      }
    } catch {
      // Keep successful quotes. A later lookup can retry missing currencies.
    }
  }
  return new Map([...ratesCache].filter(([code]) => requested.has(code)));
}

export function convertToUSD(amount: number, currency: string, rates: Map<string, number>) {
  const code = currency.toUpperCase();
  if (code === "USD") return Math.abs(amount);
  const rate = rates.get(code);
  return rate === undefined ? null : Math.abs(amount) * rate;
}

export function formatTotalUSD(totals: Map<string, number>, rates: Map<string, number>) {
  let total = 0;
  const missing: string[] = [];
  for (const [code, amount] of totals) {
    const converted = convertToUSD(amount, code, rates);
    if (converted === null) missing.push(code);
    else total += converted;
  }
  return missing.length ? `Unavailable (missing rate for ${missing.join(", ")})` : `$${formatNumber(total, 2)}`;
}

export function amountsMatch(
  amount: number, currency: string, otherAmount: number, otherCurrency: string,
  rates: Map<string, number>,
) {
  let left = Math.abs(amount);
  let right = Math.abs(otherAmount);
  if (currency.toUpperCase() !== otherCurrency.toUpperCase()) {
    const a = convertToUSD(left, currency, rates);
    const b = convertToUSD(right, otherCurrency, rates);
    if (a === null || b === null) return false;
    left = a;
    right = b;
  }
  return Math.abs(left - right) / Math.max(left, right, 0.01) <= 0.1;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function findDuplicates(
  row: BulkExpenseRow,
  existingExpenses: ToshlExpense[],
  ratesToUSD: Map<string, number>,
): ToshlExpense[] {
  const rowDate = new Date(row.date).getTime();
  return existingExpenses.filter((exp) =>
    Math.abs(rowDate - new Date(exp.date).getTime()) <= 2 * DAY_MS &&
    amountsMatch(row.amount, row.currency, exp.amount, exp.currency.code, ratesToUSD)
  );
}
