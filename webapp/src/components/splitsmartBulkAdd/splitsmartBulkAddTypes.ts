import type { SplitSettings } from "./split";
export type { SplitSmartExpense } from "../../splitsmartApi";
import type { SplitSmartExpense } from "../../splitsmartApi";
import { formatNumber } from "../../formatNumber";

// --- Types ---

export type SsBulkExpenseRow = SplitSettings & {
  _id: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  categoryId: number | null;
  categoryDisplay: string;
};

export type SsCategory = {
  id: number;
  name: string;
  parentName?: string;
};

/**
 * SplitSmart reads are snake_case and money is integer minor units. The
 * currency's decimal_places is the only way back to a decimal amount; see
 * currencyMinor.ts.
 */

export type SsBulkAddStep = 0 | 1 | 2 | 3;

export type SsBulkAddState = {
  activeStep: SsBulkAddStep;
  csvText: string;
  rows: SsBulkExpenseRow[];
  selectedIds: Set<string>;
  parseErrors: string[];
  duplicateCheckedIds: Set<string>;
  duplicateMatches: Map<string, SplitSmartExpense[]>;
  isLoadingDuplicates: boolean;
  duplicateCheckComplete: boolean;
};

/**
 * GET /api/v1/categories is one flat list with `parent_id`, not Splitwise's
 * nested parent.subcategories[]. Leaves are what a bill is filed under, so a
 * parent row only contributes its name.
 *
 * Ids stay Splitwise's integers, so an existing category mapping keeps working.
 */
export function flattenCategories(
  categories: {
    id: number;
    parent_id: number | null;
    name: string;
  }[]
): SsCategory[] {
  const parentNames = new Map<number, string>();
  categories.forEach((c) => {
    if (c.parent_id === null) parentNames.set(c.id, c.name);
  });
  return categories
    .filter((c) => c.parent_id !== null)
    .map((c) => ({
      id: c.id,
      name: c.name,
      parentName: parentNames.get(c.parent_id as number),
    }));
}

// --- CSV parsing ---

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function matchSsCategory(
  csvValue: string,
  categories: SsCategory[]
): SsCategory | null {
  const normalized = normalizeName(csvValue);
  return (
    categories.find((c) => normalizeName(c.name) === normalized) ?? null
  );
}

let rowIdCounter = 0;

export function parseCsvToSsRows(
  csvText: string,
  categories: SsCategory[] = []
): { rows: SsBulkExpenseRow[]; errors: string[] } {
  const errors: string[] = [];
  const rows: SsBulkExpenseRow[] = [];

  const lines = csvText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    errors.push("No data found.");
    return { rows, errors };
  }

  const header = lines[0]
    .toLowerCase()
    .split(",")
    .map((h) => h.trim());
  const expectedHeaders = ["date", "description", "amount", "currency"];
  const missingHeaders = expectedHeaders.filter((h) => !header.includes(h));
  if (missingHeaders.length > 0) {
    errors.push(`Missing headers: ${missingHeaders.join(", ")}`);
    return { rows, errors };
  }

  const colIndex: Record<string, number> = {};
  header.forEach((h, i) => {
    colIndex[h] = i;
  });

  const hasCategoryCol = "category" in colIndex;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const lineNum = i + 1;

    if (cols.length < 4) {
      errors.push(
        `Line ${formatNumber(lineNum)}: expected at least 4 columns, got ${formatNumber(cols.length)}`
      );
      continue;
    }

    const date = cols[colIndex["date"]];
    const description = cols[colIndex["description"]];
    const amountStr = cols[colIndex["amount"]];
    const currency = (cols[colIndex["currency"]] || "SGD").toUpperCase();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push(
        `Line ${formatNumber(lineNum)}: invalid date "${date}" (expected YYYY-MM-DD)`
      );
      continue;
    }

    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) {
      errors.push(
        `Line ${formatNumber(lineNum)}: invalid amount "${amountStr}" (expected positive number)`
      );
      continue;
    }

    let categoryId: number | null = null;
    let categoryDisplay = "";
    if (hasCategoryCol) {
      const catVal = cols[colIndex["category"]] ?? "";
      if (catVal) {
        const match = matchSsCategory(catVal, categories);
        if (match) {
          categoryId = match.id;
          categoryDisplay = match.parentName
            ? `${match.parentName} › ${match.name}`
            : match.name;
        } else {
          categoryDisplay = catVal;
        }
      }
    }

    const row: SsBulkExpenseRow = {
      _id: `ss_bulk_${++rowIdCounter}`,
      date,
      description,
      amount,
      currency,
      categoryId,
      categoryDisplay,
      friendId: null,
      friendDisplay: "",
      splitType: "i_paid_50_50",
      customPayer: "me",
      myShares: 1,
      theirShares: 1,
    };

    rows.push(row);
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push("No valid data rows found.");
  }

  return { rows, errors };
}
