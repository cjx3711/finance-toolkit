import { ToshlCategory, ToshlExpense, ToshlTag } from "../../hooks/useAccounts";
import {
  BulkTagEntry,
  computeMatchStatus,
  matchCategory,
  matchTag,
  normalizeName,
} from "../bulkAdd/bulkAddTypes";
import {
  SplitType,
  SplitwiseExpense,
  SwCategory,
} from "../splitwiseBulkAdd/splitwiseBulkAddTypes";

// --- Types ---

// A unified row carrying both the Toshl side (every row) and the Splitwise
// side (only used when splitwiseEnabled).
export type CombinedRow = {
  _id: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  // Toshl side
  toshlCategoryId: string | null;
  toshlCategoryDisplay: string;
  tags: BulkTagEntry[];
  matchStatus: "full" | "partial" | "none";
  // Splitwise side
  splitwiseEnabled: boolean;
  swCategoryId: number | null;
  swCategoryDisplay: string;
  friendId: number | null;
  friendDisplay: string;
  splitType: SplitType;
  customPayer: "me" | "them";
  myShares: number;
  theirShares: number;
};

export type CombinedAddStep = 0 | 1 | 2 | 3;

export type CombinedAddState = {
  activeStep: CombinedAddStep;
  csvText: string;
  rows: CombinedRow[];
  // Master selection = include the row's Toshl entry. Splitwise can only be
  // enabled on a selected row.
  selectedIds: Set<string>;
  promptModalOpen: boolean;
  parseErrors: string[];
  // Duplicate-check confirmation (rows the user has acknowledged).
  duplicateCheckedIds: Set<string>;
  toshlDuplicateMatches: Map<string, ToshlExpense[]>;
  swDuplicateMatches: Map<string, SplitwiseExpense[]>;
  isLoadingDuplicates: boolean;
  duplicateCheckComplete: boolean;
};

export function computeMatchStatusFor(
  row: Pick<CombinedRow, "toshlCategoryId" | "tags">
): "full" | "partial" | "none" {
  return computeMatchStatus(row.toshlCategoryId, row.tags);
}

// --- Splitwise category matching ---

function matchSwCategory(
  csvValue: string,
  categories: SwCategory[]
): SwCategory | null {
  const normalized = normalizeName(csvValue);
  return categories.find((c) => normalizeName(c.name) === normalized) ?? null;
}

// --- CSV parsing ---

let rowIdCounter = 0;

export function parseCsvToCombinedRows(
  csvText: string,
  toshlCategories: ToshlCategory[],
  allTags: ToshlTag[],
  swCategories: SwCategory[]
): { rows: CombinedRow[]; errors: string[] } {
  const errors: string[] = [];
  const rows: CombinedRow[] = [];

  const lines = csvText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    errors.push("No data found.");
    return { rows, errors };
  }

  // Validate header. `category`/`tags` are Toshl; `sw_category` pre-fills the
  // Splitwise side (whether a row is actually shared is chosen in the UI).
  const header = lines[0].toLowerCase().split(",").map((h) => h.trim());
  const requiredHeaders = ["date", "description", "amount", "currency", "category"];
  const missingHeaders = requiredHeaders.filter((h) => !header.includes(h));
  if (missingHeaders.length > 0) {
    errors.push(`Missing headers: ${missingHeaders.join(", ")}`);
    return { rows, errors };
  }

  const colIndex: Record<string, number> = {};
  header.forEach((h, i) => {
    colIndex[h] = i;
  });

  const hasTags = "tags" in colIndex;
  const hasSwCategory = "sw_category" in colIndex;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const lineNum = i + 1;

    if (cols.length < requiredHeaders.length) {
      errors.push(
        `Line ${lineNum}: expected at least ${requiredHeaders.length} columns, got ${cols.length}`
      );
      continue;
    }

    const date = cols[colIndex["date"]];
    const description = cols[colIndex["description"]];
    const amountStr = cols[colIndex["amount"]];
    const currency = (cols[colIndex["currency"]] || "SGD").toUpperCase();
    const categoryVal = cols[colIndex["category"]] ?? "";
    const tagsVal = hasTags ? cols[colIndex["tags"]] ?? "" : "";
    const swCategoryVal = hasSwCategory ? cols[colIndex["sw_category"]] ?? "" : "";

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push(`Line ${lineNum}: invalid date "${date}" (expected YYYY-MM-DD)`);
      continue;
    }

    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) {
      errors.push(
        `Line ${lineNum}: invalid amount "${amountStr}" (expected positive number)`
      );
      continue;
    }

    // Toshl category + tags
    const catMatch = matchCategory(categoryVal, toshlCategories);
    const tagNames = tagsVal
      .split("|")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const tagEntries: BulkTagEntry[] = tagNames.map((tn) => {
      const tagMatch = matchTag(tn, allTags);
      return {
        toshlId: tagMatch ? tagMatch.id : null,
        display: tagMatch ? tagMatch.name : tn,
      };
    });

    // Splitwise side — always pre-fill the category; the row is only sent to
    // Splitwise if the user ticks its checkbox in the review step.
    let swCategoryId: number | null = null;
    let swCategoryDisplay = "";
    if (swCategoryVal) {
      const swMatch = matchSwCategory(swCategoryVal, swCategories);
      if (swMatch) {
        swCategoryId = swMatch.id;
        swCategoryDisplay = swMatch.parentName
          ? `${swMatch.parentName} › ${swMatch.name}`
          : swMatch.name;
      } else {
        swCategoryDisplay = swCategoryVal;
      }
    }

    rows.push({
      _id: `combined_${++rowIdCounter}`,
      date,
      description,
      amount,
      currency,
      toshlCategoryId: catMatch ? catMatch.id : null,
      toshlCategoryDisplay: catMatch ? catMatch.name : categoryVal,
      tags: tagEntries,
      matchStatus: computeMatchStatus(catMatch ? catMatch.id : null, tagEntries),
      splitwiseEnabled: false,
      swCategoryId,
      swCategoryDisplay,
      friendId: null,
      friendDisplay: "",
      splitType: "i_paid_50_50",
      customPayer: "me",
      myShares: 1,
      theirShares: 1,
    });
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push("No valid data rows found.");
  }

  return { rows, errors };
}
