import { toMinor } from "../../currencyMinor";
export type { SplitSmartExpense } from "../../splitsmartApi";
import type { SplitSmartExpense } from "../../splitsmartApi";
import { formatNumber } from "../../formatNumber";

// --- Types ---

export type SplitType =
  | "they_owe_me_all"
  | "i_owe_them_all"
  | "i_paid_50_50"
  | "they_paid_50_50"
  | "custom";

export type SsBulkExpenseRow = {
  _id: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  categoryId: number | null;
  categoryDisplay: string;
  friendId: string | null;
  friendDisplay: string;
  splitType: SplitType;
  customPayer: "me" | "them";
  myShares: number;
  theirShares: number;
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

// --- Split calculation ---

/**
 * Who paid what and who owes what, in integer minor units.
 *
 * SplitSmart rejects a write unless SUM(paid) and SUM(owed) both equal
 * costMinor exactly, so every figure here derives from one rounding of the
 * cost. `decimals` comes from the currency, not a constant: halving a JPY
 * amount at 2dp used to invent cents that do not exist.
 */
export type SsSplitShares = {
  costMinor: number;
  mePaidMinor: number;
  meOwedMinor: number;
  friendPaidMinor: number;
  friendOwedMinor: number;
};

export function computeSplitShares(
  row: Pick<
    SsBulkExpenseRow,
    "amount" | "splitType" | "customPayer" | "myShares" | "theirShares"
  >,
  decimals: number
): SsSplitShares {
  const costMinor = toMinor(row.amount, decimals);
  // Halve in minor units and give the other side the exact remainder, so an
  // odd cost still sums to the total instead of losing or gaining a unit.
  const half = Math.floor(costMinor / 2);

  switch (row.splitType) {
    case "they_owe_me_all":
      return {
        costMinor,
        mePaidMinor: costMinor,
        meOwedMinor: 0,
        friendPaidMinor: 0,
        friendOwedMinor: costMinor,
      };
    case "i_owe_them_all":
      return {
        costMinor,
        mePaidMinor: 0,
        meOwedMinor: costMinor,
        friendPaidMinor: costMinor,
        friendOwedMinor: 0,
      };
    case "i_paid_50_50":
      return {
        costMinor,
        mePaidMinor: costMinor,
        meOwedMinor: half,
        friendPaidMinor: 0,
        friendOwedMinor: costMinor - half,
      };
    case "they_paid_50_50":
      return {
        costMinor,
        mePaidMinor: 0,
        meOwedMinor: half,
        friendPaidMinor: costMinor,
        friendOwedMinor: costMinor - half,
      };
    case "custom": {
      const total = row.myShares + row.theirShares;
      if (total <= 0) {
        return {
          costMinor,
          mePaidMinor: 0,
          meOwedMinor: 0,
          friendPaidMinor: 0,
          friendOwedMinor: 0,
        };
      }
      const myOwed = Math.round((costMinor * row.myShares) / total);
      const theirOwed = costMinor - myOwed;
      const iPaid = row.customPayer === "me";
      return {
        costMinor,
        mePaidMinor: iPaid ? costMinor : 0,
        meOwedMinor: myOwed,
        friendPaidMinor: iPaid ? 0 : costMinor,
        friendOwedMinor: theirOwed,
      };
    }
  }
}

/**
 * The body SplitSmart's POST /expenses wants. `exact` with `input` set to each
 * person's owed minor units keeps the arithmetic above authoritative instead
 * of asking the server to re-derive it from a split rule.
 */
export function toExpenseBody(
  // Structural rather than SsBulkExpenseRow so the combined tool, whose row
  // carries a Toshl side too, can pass its own shape without a cast.
  row: {
    description: string;
    date: string;
    currency: string;
    categoryId: number | null;
    friendId: string | null;
  },
  shares: SsSplitShares,
  myUserId: string,
  extra?: Record<string, unknown>
) {
  return {
    description: row.description,
    date: row.date,
    costMinor: shares.costMinor,
    currencyCode: row.currency,
    categoryId: row.categoryId,
    splitType: "exact" as const,
    participants: [
      {
        userId: myUserId,
        paidMinor: shares.mePaidMinor,
        input: shares.meOwedMinor,
      },
      {
        userId: row.friendId,
        paidMinor: shares.friendPaidMinor,
        input: shares.friendOwedMinor,
      },
    ],
    ...(extra ? { extra } : {}),
  };
}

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
