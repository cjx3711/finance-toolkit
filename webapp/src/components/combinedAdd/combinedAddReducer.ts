import type { ToshlExpense } from "../../hooks/useAccounts";
import {
  CombinedAddState,
  CombinedAddStep,
  CombinedRow,
  CombinedReviewSnapshot,
  computeMatchStatusFor,
  isValidCombinedDate,
  sortCombinedRows,
} from "./combinedAddTypes";
import type {
  SplitType,
  SplitSmartExpense,
} from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import type { BulkTagEntry } from "../bulkAdd/bulkAddTypes";

// --- Actions ---

export type CombinedAddAction =
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "SET_EDITOR_BUFFER"; buffer: CombinedAddState["editorBuffer"] }
  | { type: "SET_SUBMISSION"; submission: CombinedAddState["submission"] }
  | { type: "SELECT_MATCHING"; ids: string[]; mode: "only" | "add" }
  | { type: "IMPORT_ROWS"; rows: CombinedRow[]; mode: "add" | "replace" }
  | { type: "SET_CSV_TEXT"; text: string }
  | { type: "PARSE_CSV"; rows: CombinedRow[]; errors: string[] }
  | { type: "SET_STEP"; step: CombinedAddStep }
  | { type: "TOGGLE_PROMPT_MODAL" }
  // Master selection (Toshl inclusion)
  | { type: "TOGGLE_SELECT"; id: string }
  | { type: "SELECT_ALL" }
  | { type: "DESELECT_ALL" }
  | { type: "INVERT_SELECTION" }
  // Row edits
  | { type: "APPLY_CSV_EDIT"; rows: CombinedRow[] }
  | { type: "REMOVE_ROW"; id: string }
  | { type: "UPDATE_DATE"; id: string; date: string }
  | { type: "UPDATE_DESCRIPTION"; id: string; description: string }
  | { type: "UPDATE_AMOUNT"; id: string; amount: number; currency: string }
  // Toshl per-row
  | {
      type: "SET_ROW_TOSHL_CATEGORY";
      id: string;
      categoryId: string | null;
      categoryDisplay: string;
    }
  | { type: "SET_ROW_TAGS"; id: string; tags: BulkTagEntry[] }
  | { type: "REMOVE_ROW_TAG"; rowId: string; tagIndex: number }
  // Toshl bulk
  | {
      type: "BULK_SET_TOSHL_CATEGORY";
      categoryId: string;
      categoryDisplay: string;
    }
  | { type: "BULK_ADD_TAGS"; tags: BulkTagEntry[] }
  // SplitSmart per-row
  | { type: "TOGGLE_SPLITSMART"; id: string }
  | {
      type: "SET_ROW_SS_CATEGORY";
      id: string;
      categoryId: number | null;
      categoryDisplay: string;
    }
  | {
      type: "SET_ROW_FRIEND";
      id: string;
      friendId: string | null;
      friendDisplay: string;
    }
  | { type: "SET_ROW_SPLIT_TYPE"; id: string; splitType: SplitType }
  | { type: "SET_ROW_CUSTOM_PAYER"; id: string; customPayer: "me" | "them" }
  | {
      type: "SET_ROW_CUSTOM_SHARES";
      id: string;
      myShares: number;
      theirShares: number;
    }
  // SplitSmart bulk
  | { type: "BULK_SET_SPLITSMART"; enabled: boolean }
  | { type: "BULK_SET_FRIEND"; friendId: string; friendDisplay: string }
  | { type: "BULK_SET_SPLIT_TYPE"; splitType: SplitType }
  | {
      type: "BULK_SET_SS_CATEGORY";
      categoryId: number;
      categoryDisplay: string;
    }
  // Duplicate check
  | { type: "TOGGLE_DUPLICATE_CHECKED"; id: string }
  | { type: "SELECT_ALL_DUPLICATES" }
  | { type: "DESELECT_ALL_DUPLICATES" }
  | {
      type: "SET_DUPLICATE_MATCHES";
      toshl: Map<string, ToshlExpense[]>;
      ss: Map<string, SplitSmartExpense[]>;
    }
  | { type: "SET_DUPLICATE_CHECK_LOADING"; loading: boolean }
  | { type: "SET_DUPLICATE_CHECK_COMPLETE" };

export const initialState: CombinedAddState = {
  undoStack: [],
  redoStack: [],
  editorBuffer: null,
  submission: null,
  activeStep: 0,
  csvText: "",
  rows: [],
  selectedIds: new Set(),
  promptModalOpen: false,
  parseErrors: [],
  duplicateCheckedIds: new Set(),
  toshlDuplicateMatches: new Map(),
  ssDuplicateMatches: new Map(),
  isLoadingDuplicates: false,
  duplicateCheckComplete: false,
};

function updateRow(
  rows: CombinedRow[],
  id: string,
  updater: (row: CombinedRow) => CombinedRow,
): CombinedRow[] {
  return rows.map((r) => (r._id === id ? updater(r) : r));
}

// Invariant: a row cannot be marked for SplitSmart unless it is also selected
// for Toshl. Strip splitsmartEnabled from any row not in selectedIds.
function enforceSelectionInvariant(
  rows: CombinedRow[],
  selectedIds: Set<string>,
): CombinedRow[] {
  return rows.map((r) =>
    !selectedIds.has(r._id) && r.splitsmartEnabled
      ? { ...r, splitsmartEnabled: false }
      : r,
  );
}

function enableSplitSmart(rows: CombinedRow[], row: CombinedRow): CombinedRow {
  const previous = rows
    .slice(
      0,
      rows.findIndex((r) => r._id === row._id),
    )
    .reverse()
    .find((r) => r.splitsmartEnabled && r.friendId !== null);
  return {
    ...row,
    splitsmartEnabled: true,
    ...(!row.friendId && previous
      ? { friendId: previous.friendId, friendDisplay: previous.friendDisplay }
      : {}),
  };
}

function reduceCombinedAddState(
  state: CombinedAddState,
  action: CombinedAddAction,
): CombinedAddState {
  // Submitted drafts are receipts: reopening one must never resend expenses.
  if (state.submission && action.type !== "SET_SUBMISSION") return state;
  switch (action.type) {
    case "SET_EDITOR_BUFFER":
      return { ...state, editorBuffer: action.buffer };
    case "SET_SUBMISSION":
      return { ...state, submission: action.submission, activeStep: 3 };
    case "IMPORT_ROWS": {
      const rows =
        action.mode === "add" ? [...state.rows, ...action.rows] : action.rows;
      return {
        ...initialState,
        rows: sortCombinedRows(rows),
        activeStep: 1,
        selectedIds: new Set(
          action.mode === "add"
            ? [...state.selectedIds, ...action.rows.map((r) => r._id)]
            : action.rows.map((r) => r._id),
        ),
      };
    }
    case "SELECT_MATCHING": {
      const selectedIds = new Set(
        action.mode === "add"
          ? [...state.selectedIds, ...action.ids]
          : action.ids,
      );
      return {
        ...state,
        selectedIds,
        rows: enforceSelectionInvariant(state.rows, selectedIds),
        duplicateCheckComplete: false,
        duplicateCheckedIds: new Set(),
      };
    }
    case "SET_CSV_TEXT":
      return { ...state, csvText: action.text };

    case "PARSE_CSV":
      return {
        ...state,
        rows: action.errors.length ? state.rows : sortCombinedRows(action.rows),
        parseErrors: action.errors,
        selectedIds: action.errors.length
          ? state.selectedIds
          : new Set(action.rows.map((r) => r._id)),
        duplicateCheckedIds: new Set(),
        toshlDuplicateMatches: new Map(),
        ssDuplicateMatches: new Map(),
        duplicateCheckComplete: false,
      };

    case "SET_STEP":
      return {
        ...state,
        activeStep: action.step,
        ...(action.step < 2
          ? {
              duplicateCheckComplete: false,
              duplicateCheckedIds: new Set<string>(),
            }
          : {}),
      };

    case "TOGGLE_PROMPT_MODAL":
      return { ...state, promptModalOpen: !state.promptModalOpen };

    case "TOGGLE_SELECT": {
      const next = new Set(state.selectedIds);
      if (next.has(action.id)) next.delete(action.id);
      else next.add(action.id);
      return {
        ...state,
        selectedIds: next,
        rows: enforceSelectionInvariant(state.rows, next),
      };
    }

    case "SELECT_ALL":
      return {
        ...state,
        selectedIds: new Set(state.rows.map((r) => r._id)),
      };

    case "DESELECT_ALL": {
      const next = new Set<string>();
      return {
        ...state,
        selectedIds: next,
        rows: enforceSelectionInvariant(state.rows, next),
      };
    }

    case "INVERT_SELECTION": {
      const inverted = new Set(
        state.rows
          .filter((r) => !state.selectedIds.has(r._id))
          .map((r) => r._id),
      );
      return {
        ...state,
        selectedIds: inverted,
        rows: enforceSelectionInvariant(state.rows, inverted),
      };
    }

    case "REMOVE_ROW":
    case "APPLY_CSV_EDIT": {
      const rows =
        action.type === "REMOVE_ROW"
          ? state.rows.filter((row) => row._id !== action.id)
          : sortCombinedRows(action.rows);
      const previousIds = new Set(state.rows.map((row) => row._id));
      return {
        ...state,
        rows,
        selectedIds: new Set(
          rows
            .filter(
              (row) =>
                state.selectedIds.has(row._id) || !previousIds.has(row._id),
            )
            .map((row) => row._id),
        ),
        editorBuffer: null,
        parseErrors: [],
        duplicateCheckedIds: new Set(),
        toshlDuplicateMatches: new Map(),
        ssDuplicateMatches: new Map(),
        duplicateCheckComplete: false,
        isLoadingDuplicates: false,
      };
    }

    case "UPDATE_DATE": {
      if (!isValidCombinedDate(action.date)) return state;
      const row = state.rows.find((r) => r._id === action.id);
      if (!row) return state;
      if (row.date === action.date) return { ...state, editorBuffer: null };

      return {
        ...state,
        rows: sortCombinedRows(
          updateRow(state.rows, action.id, (r) => ({ ...r, date: action.date })),
        ),
        editorBuffer: null,
        duplicateCheckedIds: new Set(),
        toshlDuplicateMatches: new Map(),
        ssDuplicateMatches: new Map(),
        duplicateCheckComplete: false,
        isLoadingDuplicates: false,
      };
    }

    case "UPDATE_DESCRIPTION":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          description: action.description,
        })),
      };

    case "UPDATE_AMOUNT":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          amount: action.amount,
          currency: action.currency.toUpperCase(),
        })),
      };

    case "SET_ROW_TOSHL_CATEGORY":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => {
          const updated = {
            ...r,
            toshlCategoryId: action.categoryId,
            toshlCategoryDisplay: action.categoryDisplay,
          };
          updated.matchStatus = computeMatchStatusFor(updated);
          return updated;
        }),
      };

    case "SET_ROW_TAGS":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => {
          const updated = { ...r, tags: action.tags };
          updated.matchStatus = computeMatchStatusFor(updated);
          return updated;
        }),
      };

    case "REMOVE_ROW_TAG":
      return {
        ...state,
        rows: updateRow(state.rows, action.rowId, (r) => {
          const tags = r.tags.filter((_, i) => i !== action.tagIndex);
          const updated = { ...r, tags };
          updated.matchStatus = computeMatchStatusFor(updated);
          return updated;
        }),
      };

    case "BULK_SET_TOSHL_CATEGORY":
      return {
        ...state,
        rows: state.rows.map((r) => {
          if (!state.selectedIds.has(r._id)) return r;
          const updated = {
            ...r,
            toshlCategoryId: action.categoryId,
            toshlCategoryDisplay: action.categoryDisplay,
          };
          updated.matchStatus = computeMatchStatusFor(updated);
          return updated;
        }),
      };

    case "BULK_ADD_TAGS":
      return {
        ...state,
        rows: state.rows.map((r) => {
          if (!state.selectedIds.has(r._id)) return r;
          const existingIds = new Set(r.tags.map((t) => t.toshlId));
          const newTags = action.tags.filter(
            (t) => !existingIds.has(t.toshlId),
          );
          const tags = [...r.tags, ...newTags];
          const updated = { ...r, tags };
          updated.matchStatus = computeMatchStatusFor(updated);
          return updated;
        }),
      };

    case "TOGGLE_SPLITSMART":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => {
          // Only allow enabling on a selected (Toshl-included) row.
          if (!r.splitsmartEnabled && !state.selectedIds.has(r._id)) return r;
          return r.splitsmartEnabled
            ? { ...r, splitsmartEnabled: false }
            : enableSplitSmart(state.rows, r);
        }),
      };

    case "SET_ROW_SS_CATEGORY":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          ssCategoryId: action.categoryId,
          ssCategoryDisplay: action.categoryDisplay,
        })),
      };

    case "SET_ROW_FRIEND":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          friendId: action.friendId,
          friendDisplay: action.friendDisplay,
        })),
      };

    case "SET_ROW_SPLIT_TYPE":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          splitType: action.splitType,
        })),
      };

    case "SET_ROW_CUSTOM_PAYER":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          customPayer: action.customPayer,
        })),
      };

    case "SET_ROW_CUSTOM_SHARES":
      if (
        !Number.isFinite(action.myShares) ||
        !Number.isFinite(action.theirShares)
      )
        return state;
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          myShares: action.myShares,
          theirShares: action.theirShares,
        })),
      };

    case "BULK_SET_SPLITSMART":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? action.enabled
              ? enableSplitSmart(state.rows, r)
              : { ...r, splitsmartEnabled: false }
            : r,
        ),
      };

    case "BULK_SET_FRIEND":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? {
                ...r,
                friendId: action.friendId,
                friendDisplay: action.friendDisplay,
              }
            : r,
        ),
      };

    case "BULK_SET_SPLIT_TYPE":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? { ...r, splitType: action.splitType }
            : r,
        ),
      };

    case "BULK_SET_SS_CATEGORY":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? {
                ...r,
                ssCategoryId: action.categoryId,
                ssCategoryDisplay: action.categoryDisplay,
              }
            : r,
        ),
      };

    case "TOGGLE_DUPLICATE_CHECKED": {
      const next = new Set(state.duplicateCheckedIds);
      if (next.has(action.id)) next.delete(action.id);
      else next.add(action.id);
      return { ...state, duplicateCheckedIds: next };
    }

    case "SELECT_ALL_DUPLICATES":
      return {
        ...state,
        duplicateCheckedIds: new Set(
          state.rows
            .filter((r) => state.selectedIds.has(r._id))
            .map((r) => r._id),
        ),
      };

    case "DESELECT_ALL_DUPLICATES":
      return { ...state, duplicateCheckedIds: new Set() };

    case "SET_DUPLICATE_MATCHES":
      return {
        ...state,
        toshlDuplicateMatches: action.toshl,
        ssDuplicateMatches: action.ss,
      };

    case "SET_DUPLICATE_CHECK_LOADING":
      return { ...state, isLoadingDuplicates: action.loading };

    case "SET_DUPLICATE_CHECK_COMPLETE":
      return { ...state, duplicateCheckComplete: true };

    default:
      return state;
  }
}

export const REVIEW_HISTORY_LIMIT = 50;

function snapshot(state: CombinedAddState): CombinedReviewSnapshot {
  return { rows: state.rows, selectedIds: [...state.selectedIds] };
}

export function combinedAddReducer(
  state: CombinedAddState,
  action: CombinedAddAction,
): CombinedAddState {
  // History must never undo a submission or turn a receipt into an editable draft.
  if (state.submission && action.type !== "SET_SUBMISSION") return state;
  if (action.type === "UNDO" || action.type === "REDO") {
    const source = action.type === "UNDO" ? state.undoStack : state.redoStack;
    const previous = source[source.length - 1];
    if (!previous) return state;
    const current = snapshot(state);
    return {
      ...state,
      rows: previous.rows,
      selectedIds: new Set(previous.selectedIds),
      undoStack:
        action.type === "UNDO"
          ? state.undoStack.slice(0, -1)
          : [...state.undoStack, current].slice(-REVIEW_HISTORY_LIMIT),
      redoStack:
        action.type === "REDO"
          ? state.redoStack.slice(0, -1)
          : [...state.redoStack, current].slice(-REVIEW_HISTORY_LIMIT),
      activeStep: 1,
      editorBuffer: null,
      parseErrors: [],
      duplicateCheckedIds: new Set(),
      toshlDuplicateMatches: new Map(),
      ssDuplicateMatches: new Map(),
      duplicateCheckComplete: false,
      isLoadingDuplicates: false,
    };
  }
  const next = reduceCombinedAddState(state, action);
  if (action.type === "SET_SUBMISSION")
    return { ...next, undoStack: [], redoStack: [] };
  if (next.rows === state.rows && next.selectedIds === state.selectedIds)
    return next;
  const before = snapshot(state);
  // Ignore no-op selections/edits so redo remains available until data changes.
  if (JSON.stringify(before) === JSON.stringify(snapshot(next))) return next;
  return {
    ...next,
    undoStack: [...state.undoStack, before].slice(-REVIEW_HISTORY_LIMIT),
    redoStack: [],
  };
}
