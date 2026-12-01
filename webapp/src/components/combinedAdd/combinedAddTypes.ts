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
  SplitSmartExpense,
  SsCategory,
} from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import { formatNumber } from "../../formatNumber";

// --- Types ---

// A unified row carrying both the Toshl side (every row) and the SplitSmart
// side (only used when splitsmartEnabled).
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
  // SplitSmart side
  splitsmartEnabled: boolean;
  ssCategoryId: number | null;
  ssCategoryDisplay: string;
  friendId: string | null;
  friendDisplay: string;
  splitType: SplitType;
  customPayer: "me" | "them";
  myShares: number;
  theirShares: number;
};

export type CombinedAddStep = 0 | 1 | 2 | 3;

export type CombinedEditorBuffer =
  | { kind: "csv"; value: string }
  | { kind: "date" | "description"; id: string; value: string }
  | { kind: "amount"; id: string; amount: string; currency: string };

export type CombinedReviewSnapshot = {
  rows: CombinedRow[];
  selectedIds: string[];
};

export type CombinedAddState = {
  undoStack: CombinedReviewSnapshot[];
  redoStack: CombinedReviewSnapshot[];
  editorBuffer: CombinedEditorBuffer | null;
  submission: {
    status: "running" | "finished";
    ssCreated: number;
    toshlCreated: number;
    failed: number;
    current: number;
    total: number;
  } | null;
  activeStep: CombinedAddStep;
  csvText: string;
  rows: CombinedRow[];
  // Master selection = include the row's Toshl entry. SplitSmart can only be
  // enabled on a selected row.
  selectedIds: Set<string>;
  promptModalOpen: boolean;
  parseErrors: string[];
  // Duplicate-check confirmation (rows the user has acknowledged).
  duplicateCheckedIds: Set<string>;
  toshlDuplicateMatches: Map<string, ToshlExpense[]>;
  ssDuplicateMatches: Map<string, SplitSmartExpense[]>;
  isLoadingDuplicates: boolean;
  duplicateCheckComplete: boolean;
};

export function computeMatchStatusFor(
  row: Pick<CombinedRow, "toshlCategoryId" | "tags">,
): "full" | "partial" | "none" {
  return computeMatchStatus(row.toshlCategoryId, row.tags);
}

// --- SplitSmart category matching ---

function matchSsCategory(
  csvValue: string,
  categories: SsCategory[],
): SsCategory | null {
  const normalized = normalizeName(csvValue);
  return (
    categories.find(
      (c) =>
        normalizeName(c.name) === normalized ||
        normalizeName(c.parentName ? `${c.parentName} › ${c.name}` : c.name) ===
          normalized,
    ) ?? null
  );
}

export function sortCombinedRows(rows: CombinedRow[]): CombinedRow[] {
  return [...rows].sort((a, b) => a.date.localeCompare(b.date));
}

export function isValidCombinedDate(date: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}

export function combinedRowsToCsv(
  rows: CombinedRow[],
  includeIds = false,
): string {
  const escape = (value: string | number) => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const header = [
    "date",
    "description",
    "amount",
    "currency",
    "category",
    "tags",
    "ss_category",
  ];
  if (includeIds) header.push("row_id");
  return [
    header.join(","),
    ...rows.map((row) => {
      const values: (string | number)[] = [
        row.date,
        row.description,
        row.amount,
        row.currency,
        row.toshlCategoryDisplay,
        row.tags.map((tag) => tag.display).join("|"),
        row.ssCategoryDisplay,
      ];
      if (includeIds) values.push(row._id);
      return values.map(escape).join(",");
    }),
  ].join("\n");
}

// Parse quoted commas, escaped quotes and multiline descriptions without losing data.
function readCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  const finishField = () => {
    record.push(field);
    field = "";
    closedQuote = false;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else field += char;
    } else if (char === ",") {
      finishField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      finishField();
      if (record.some((value) => value.trim())) records.push(record);
      record = [];
    } else if (char === '"' && !field.trim() && !closedQuote) {
      field = "";
      quoted = true;
    } else if (closedQuote) {
      if (char.trim())
        throw new Error("Unexpected text after a closing quote.");
    } else {
      if (char === '"')
        throw new Error(
          "Quotes inside a field must be escaped as two quotes inside a quoted field.",
        );
      field += char;
    }
  }
  if (quoted) throw new Error("Unclosed quoted CSV field.");
  finishField();
  if (record.some((value) => value.trim())) records.push(record);
  return records;
}

// --- CSV parsing ---

export function parseCsvToCombinedRows(
  csvText: string,
  toshlCategories: ToshlCategory[],
  allTags: ToshlTag[],
  ssCategories: SsCategory[],
  editingRows?: CombinedRow[],
): { rows: CombinedRow[]; errors: string[] } {
  const errors: string[] = [];
  const rows: CombinedRow[] = [];

  let lines: string[][];
  try {
    lines = readCsv(csvText.replace(/^\uFEFF/, ""));
  } catch (error) {
    return { rows: [], errors: [String(error)] };
  }
  const originals = new Map(editingRows?.map((row) => [row._id, row]));
  const seenIds = new Set<string>();

  if (lines.length === 0) {
    errors.push("No data found.");
    return { rows, errors };
  }

  // Validate header. `category`/`tags` are Toshl; `ss_category` pre-fills the
  // SplitSmart side (whether a row is actually shared is chosen in the UI).
  const header = lines[0].map((h) => h.trim().toLowerCase());
  if (editingRows && !header.includes("row_id")) {
    return {
      rows: [],
      errors: [
        "Keep the row_id column to preserve row settings. Leave it blank for new rows.",
      ],
    };
  }
  const requiredHeaders = [
    "date",
    "description",
    "amount",
    "currency",
    "category",
  ];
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
  const hasSsCategory = "ss_category" in colIndex;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i];
    const lineNum = i + 1;

    if (cols.length < requiredHeaders.length || cols.length > header.length) {
      errors.push(
        `Line ${formatNumber(lineNum)}: expected at least ${formatNumber(requiredHeaders.length)} columns, got ${formatNumber(cols.length)}`,
      );
      continue;
    }

    const date = (cols[colIndex["date"]] ?? "").trim();
    const description = cols[colIndex["description"]] ?? "";
    const amountStr = (cols[colIndex["amount"]] ?? "").trim();
    const currency = (cols[colIndex["currency"]] || "SGD").trim().toUpperCase();
    const categoryVal = cols[colIndex["category"]] ?? "";
    const tagsVal = hasTags ? (cols[colIndex["tags"]] ?? "") : "";
    const ssCategoryVal = hasSsCategory
      ? (cols[colIndex["ss_category"]] ?? "")
      : "";

    if (!isValidCombinedDate(date)) {
      errors.push(
        `Line ${formatNumber(lineNum)}: invalid date "${date}" (expected YYYY-MM-DD)`,
      );
      continue;
    }

    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      errors.push(
        `Line ${formatNumber(lineNum)}: invalid amount "${amountStr}" (expected positive number)`,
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

    // SplitSmart side — always pre-fill the category; the row is only sent to
    // SplitSmart if the user ticks its checkbox in the review step.
    let ssCategoryId: number | null = null;
    let ssCategoryDisplay = "";
    if (ssCategoryVal) {
      const ssMatch = matchSsCategory(ssCategoryVal, ssCategories);
      if (ssMatch) {
        ssCategoryId = ssMatch.id;
        ssCategoryDisplay = ssMatch.parentName
          ? `${ssMatch.parentName} › ${ssMatch.name}`
          : ssMatch.name;
      } else {
        ssCategoryDisplay = ssCategoryVal;
      }
    }

    const id = editingRows ? (cols[colIndex["row_id"]] ?? "").trim() : "";
    const original = originals.get(id);
    if (id && (!original || seenIds.has(id))) {
      errors.push(
        `Line ${formatNumber(lineNum)}: unknown or repeated row_id. Keep existing IDs or leave blank for new rows.`,
      );
      continue;
    }
    if (id) seenIds.add(id);
    const row: CombinedRow = {
      _id: original?._id ?? crypto.randomUUID(),
      date,
      description,
      amount,
      currency,
      toshlCategoryId: catMatch ? catMatch.id : null,
      toshlCategoryDisplay: catMatch ? catMatch.name : categoryVal,
      tags: tagEntries,
      matchStatus: computeMatchStatus(
        catMatch ? catMatch.id : null,
        tagEntries,
      ),
      splitsmartEnabled: false,
      ssCategoryId,
      ssCategoryDisplay,
      friendId: null,
      friendDisplay: "",
      splitType: "i_paid_50_50",
      customPayer: "me",
      myShares: 1,
      theirShares: 1,
    };
    if (original) {
      Object.assign(row, {
        splitsmartEnabled: original.splitsmartEnabled,
        friendId: original.friendId,
        friendDisplay: original.friendDisplay,
        splitType: original.splitType,
        customPayer: original.customPayer,
        myShares: original.myShares,
        theirShares: original.theirShares,
      });
      // Preserve resolved IDs when a category/tag has disappeared from the latest lookup.
      if (categoryVal === original.toshlCategoryDisplay)
        row.toshlCategoryId = original.toshlCategoryId;
      if (tagsVal === original.tags.map((tag) => tag.display).join("|"))
        row.tags = original.tags;
      if (ssCategoryVal === original.ssCategoryDisplay)
        row.ssCategoryId = original.ssCategoryId;
      row.matchStatus = computeMatchStatusFor(row);
    }
    rows.push(row);
  }

  if (rows.length === 0 && errors.length === 0 && !editingRows) {
    errors.push("No valid data rows found.");
  }

  return { rows: sortCombinedRows(rows), errors };
}
