import {
  editSplits,
  splitFriends,
  withSplitFriends,
  type SplitEdit,
} from "../splitsmartBulkAdd/split";
import type { ToshlExpense } from "../../hooks/useAccounts";
import {
  CombinedAddState,
  CombinedAddStep,
  CombinedBulkEdit,
  ExpenseBuffer,
  CombinedRow,
  CombinedReviewSnapshot,
  computeMatchStatusFor,
  isValidCombinedDate,
  sortCombinedRows,
} from "./combinedAddTypes";
import type { SplitSmartExpense } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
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
  | { type: "SET_INCLUDED"; ids: string[]; included: boolean }
  | { type: "TOGGLE_SELECT"; id: string }
  | { type: "SELECT_ALL" }
  | { type: "DESELECT_ALL" }
  | { type: "INVERT_SELECTION" }
  | { type: "APPLY_BULK_EDIT"; changes: CombinedBulkEdit }
  | {
      type: "ADD_EXPENSE";
      row: CombinedRow;
      afterId: string | null;
      next: ExpenseBuffer | null;
    }
  | { type: "SORT_BY_DATE" }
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
  // SplitSmart per-row
  | { type: "TOGGLE_SPLITSMART"; id: string }
  | {
      type: "SET_ROW_SS_CATEGORY";
      id: string;
      categoryId: number | null;
      categoryDisplay: string;
    }
  | Extract<SplitEdit, { id: string }>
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
  activeStep: 1,
  csvText: "",
  rows: [],
  selectedIds: new Set(),
  bulkIds: new Set(),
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

function enableSplitSmart(rows: CombinedRow[], row: CombinedRow): CombinedRow {
  const previous = rows
    .slice(
      0,
      rows.findIndex((r) => r._id === row._id),
    )
    .reverse()
    .find((r) => r.splitsmartEnabled && r.friendId !== null);
  const enabled = { ...row, splitsmartEnabled: true };
  return !row.friendId && previous
    ? withSplitFriends(enabled, splitFriends(previous))
    : enabled;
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
    case "SORT_BY_DATE":
      return { ...state, rows: sortCombinedRows(state.rows) };
    case "IMPORT_ROWS": {
      const append = action.mode === "add";
      return {
        ...initialState,
        rows: append ? [...state.rows, ...action.rows] : action.rows,
        selectedIds: new Set([
          ...(append ? state.selectedIds : []),
          ...action.rows.map((r) => r._id),
        ]),
      };
    }
    case "ADD_EXPENSE": {
      const { row, afterId, next } = action;
      const index =
        afterId === null
          ? state.rows.length
          : state.rows.findIndex((r) => r._id === afterId) + 1;
      if (afterId !== null && !index) return state;
      if (state.rows.some((r) => r._id === row._id)) return state;
      return {
        ...initialState,
        rows: [...state.rows.slice(0, index), row, ...state.rows.slice(index)],
        csvText: state.csvText,
        editorBuffer: next,
        selectedIds: new Set([...state.selectedIds, row._id]),
      };
    }
    case "SELECT_MATCHING":
      return {
        ...state,
        bulkIds: new Set(
          action.mode === "add"
            ? [...state.bulkIds, ...action.ids]
            : action.ids,
        ),
      };
    case "SET_CSV_TEXT":
      return { ...state, csvText: action.text, parseErrors: [] };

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
        bulkIds: action.step < 2 ? state.bulkIds : new Set(),
        ...(action.step < 2
          ? {
              isLoadingDuplicates: false,
              duplicateCheckComplete: false,
              duplicateCheckedIds: new Set<string>(),
            }
          : {}),
      };

    case "TOGGLE_PROMPT_MODAL":
      return { ...state, promptModalOpen: !state.promptModalOpen };

    case "TOGGLE_SELECT": {
      const bulkIds = new Set(state.bulkIds);
      if (bulkIds.has(action.id)) bulkIds.delete(action.id);
      else bulkIds.add(action.id);
      return { ...state, bulkIds };
    }
    case "SELECT_ALL":
      return { ...state, bulkIds: new Set(state.rows.map((r) => r._id)) };
    case "DESELECT_ALL":
      return { ...state, bulkIds: new Set() };
    case "INVERT_SELECTION":
      return {
        ...state,
        bulkIds: new Set(
          state.rows.filter((r) => !state.bulkIds.has(r._id)).map((r) => r._id),
        ),
      };
    case "SET_INCLUDED": {
      const selectedIds = new Set(state.selectedIds);
      for (const id of action.ids) {
        if (action.included) selectedIds.add(id);
        else selectedIds.delete(id);
      }
      return {
        ...state,
        selectedIds,
        rows: state.rows.map((row) =>
          !selectedIds.has(row._id) && row.splitsmartEnabled
            ? { ...row, splitsmartEnabled: false }
            : row,
        ),
      };
    }

    case "REMOVE_ROW":
    case "APPLY_CSV_EDIT": {
      const rows =
        action.type === "REMOVE_ROW"
          ? state.rows.filter((row) => row._id !== action.id)
          : action.rows;
      const previousIds = new Set(state.rows.map((row) => row._id));
      return {
        ...state,
        rows,
        bulkIds: new Set(
          rows.filter((r) => state.bulkIds.has(r._id)).map((r) => r._id),
        ),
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
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          date: action.date,
        })),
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

    case "APPLY_BULK_EDIT": {
      const {
        category,
        tags,
        splitsmartEnabled,
        ssCategory,
        friends,
        splitType,
      } = action.changes;
      const rows = state.rows.map((row) => {
        if (!state.bulkIds.has(row._id)) return row;
        let updated = { ...row };
        if (category) {
          updated.toshlCategoryId = category.id;
          updated.toshlCategoryDisplay = category.label;
        }
        if (tags) {
          const existing = new Set(row.tags.map((tag) => tag.toshlId));
          updated.tags = [
            ...row.tags,
            ...tags.filter((tag) => !existing.has(tag.toshlId)),
          ];
        }
        updated.matchStatus = computeMatchStatusFor(updated);
        if (ssCategory) {
          updated.ssCategoryId = ssCategory.id;
          updated.ssCategoryDisplay = ssCategory.label;
        }
        if (friends) updated = withSplitFriends(updated, friends);
        if (splitType) updated.splitType = splitType;
        if (splitsmartEnabled !== undefined) {
          updated =
            splitsmartEnabled && state.selectedIds.has(row._id)
              ? enableSplitSmart(state.rows, updated)
              : { ...updated, splitsmartEnabled: false };
        }
        return updated;
      });
      return { ...state, rows, bulkIds: new Set() };
    }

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

    case "SET_ROW_FRIENDS":
    case "SET_ROW_SPLIT_TYPE":
    case "SET_ROW_PAYER":
    case "SET_ROW_CUSTOM_SHARES": {
      const rows = editSplits(state.rows, state.bulkIds, action);
      return rows === state.rows ? state : { ...state, rows };
    }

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
      bulkIds: new Set(),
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
