import {
  CombinedAddState,
  CombinedRow,
  CombinedReviewSnapshot,
} from "./combinedAddTypes";
import { initialState, REVIEW_HISTORY_LIMIT } from "./combinedAddReducer";

export const DRAFT_STORAGE_KEY = "finance-toolkit.combined-drafts.v1";

export interface CombinedDraft {
  id: string;
  name: string;
  updatedAt: string;
  state: CombinedAddState;
}

export interface DraftCollection {
  version: 1;
  activeId: string;
  drafts: CombinedDraft[];
}

export function newDraft(
  state: CombinedAddState = initialState,
  name = "Untitled draft",
): CombinedDraft {
  return {
    id: crypto.randomUUID(),
    name,
    updatedAt: new Date().toISOString(),
    state,
  };
}

export function emptyCollection(): DraftCollection {
  const draft = newDraft();
  return { version: 1, activeId: draft.id, drafts: [draft] };
}

export function serializeDrafts(collection: DraftCollection): string {
  return JSON.stringify(collection, (_key, value: unknown) => {
    if (_key === "bulkIds") return undefined;
    if (value instanceof Set) return [...value];
    if (value instanceof Map) return [...value.entries()];
    return value;
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}
function isRow(value: unknown): value is CombinedRow {
  if (!isObject(value)) return false;
  return (
    [
      "_id",
      "date",
      "description",
      "currency",
      "toshlCategoryDisplay",
      "ssCategoryDisplay",
      "friendDisplay",
    ].every((key) => typeof value[key] === "string") &&
    ["amount", "myShares", "theirShares"].every(
      (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
    ) &&
    ["toshlCategoryId", "friendId"].every(
      (key) => value[key] === null || typeof value[key] === "string",
    ) &&
    (value.friendPayerId === undefined ||
      typeof value.friendPayerId === "string") &&
    (value.additionalFriends === undefined ||
      (Array.isArray(value.additionalFriends) &&
        value.additionalFriends.every(
          (f) =>
            isObject(f) &&
            typeof f.id === "string" &&
            typeof f.label === "string" &&
            typeof f.shares === "number" &&
            Number.isFinite(f.shares),
        ))) &&
    (value.ssCategoryId === null || typeof value.ssCategoryId === "number") &&
    typeof value.splitsmartEnabled === "boolean" &&
    ["full", "partial", "none"].includes(String(value.matchStatus)) &&
    [
      "i_paid_50_50",
      "they_paid_50_50",
      "they_owe_me_all",
      "i_owe_them_all",
      "custom",
    ].includes(String(value.splitType)) &&
    ["me", "them"].includes(String(value.customPayer)) &&
    Array.isArray(value.tags) &&
    value.tags.every(
      (tag) =>
        isObject(tag) &&
        typeof tag.display === "string" &&
        (tag.toshlId === null || typeof tag.toshlId === "string"),
    )
  );
}

function readHistory(value: unknown): CombinedReviewSnapshot[] {
  // Existing drafts predate undo/redo.
  if (value === undefined) return [];
  if (!Array.isArray(value))
    throw new Error("The saved edit history is invalid.");
  return value.slice(-REVIEW_HISTORY_LIMIT).map((entry) => {
    if (
      !isObject(entry) ||
      !Array.isArray(entry.rows) ||
      !entry.rows.every(isRow) ||
      !strings(entry.selectedIds) ||
      new Set(entry.rows.map((row) => row._id)).size !== entry.rows.length
    ) {
      throw new Error("The saved edit history is invalid.");
    }
    const rowIds = new Set(entry.rows.map((row) => row._id));
    if (!entry.selectedIds.every((id) => rowIds.has(id)))
      throw new Error("The saved edit history is invalid.");
    return { rows: entry.rows, selectedIds: entry.selectedIds };
  });
}

export function deserializeDrafts(raw: string): DraftCollection {
  const parsed: unknown = JSON.parse(raw);
  if (
    !isObject(parsed) ||
    parsed.version !== 1 ||
    typeof parsed.activeId !== "string" ||
    !Array.isArray(parsed.drafts) ||
    parsed.drafts.length === 0
  ) {
    throw new Error(
      "Saved drafts have an unsupported or invalid format. The stored data has been left untouched.",
    );
  }
  const drafts = parsed.drafts.map((draft): CombinedDraft => {
    if (
      !isObject(draft) ||
      typeof draft.id !== "string" ||
      typeof draft.name !== "string" ||
      typeof draft.updatedAt !== "string" ||
      !isObject(draft.state)
    )
      throw new Error(
        "A saved draft is invalid. The stored data has been left untouched.",
      );
    const state = draft.state;
    if (
      !Array.isArray(state.rows) ||
      !state.rows.every(isRow) ||
      new Set(state.rows.map((r) => r._id)).size !== state.rows.length ||
      typeof state.csvText !== "string" ||
      !strings(state.selectedIds) ||
      !strings(state.parseErrors) ||
      !strings(state.duplicateCheckedIds) ||
      typeof state.activeStep !== "number" ||
      ![0, 1, 2, 3].includes(state.activeStep)
    )
      throw new Error(
        "A saved draft is invalid. The stored data has been left untouched.",
      );
    const editorBuffer = state.editorBuffer ?? null;
    if (
      editorBuffer !== null &&
      (!isObject(editorBuffer) ||
        !(
          (editorBuffer.kind === "expense" &&
            (editorBuffer.afterId === null ||
              state.rows.some((row) => row._id === editorBuffer.afterId)) &&
            typeof editorBuffer.addAnother === "boolean" &&
            isRow(editorBuffer.row) &&
            typeof editorBuffer.amount === "string") ||
          (editorBuffer.kind === "csv" &&
            typeof editorBuffer.value === "string") ||
          (typeof editorBuffer.id === "string" &&
            state.rows.some((row) => row._id === editorBuffer.id) &&
            (((editorBuffer.kind === "date" ||
              editorBuffer.kind === "description") &&
              typeof editorBuffer.value === "string") ||
              (editorBuffer.kind === "amount" &&
                typeof editorBuffer.amount === "string" &&
                typeof editorBuffer.currency === "string")))
        ))
    )
      throw new Error("The saved row edit is invalid.");
    const submission = state.submission;
    if (
      submission !== null &&
      (!isObject(submission) ||
        !["running", "finished"].includes(String(submission.status)) ||
        !["ssCreated", "toshlCreated", "failed", "current", "total"].every(
          (key) =>
            typeof submission[key] === "number" &&
            Number.isFinite(submission[key]),
        ))
    )
      throw new Error("The saved submission receipt is invalid.");
    // Refresh duplicate checks when resuming; never restore an in-flight request.
    return {
      id: draft.id,
      name: draft.name,
      updatedAt: draft.updatedAt,
      state: {
        ...initialState,
        undoStack: submission ? [] : readHistory(state.undoStack),
        redoStack: submission ? [] : readHistory(state.redoStack),
        editorBuffer: editorBuffer as CombinedAddState["editorBuffer"],
        csvText: state.csvText,
        rows: state.rows,
        selectedIds: new Set(state.selectedIds),
        parseErrors: state.parseErrors,
        duplicateCheckedIds: submission
          ? new Set(state.duplicateCheckedIds)
          : new Set(),
        activeStep: submission
          ? 3
          : state.activeStep === 0 && state.csvText && !editorBuffer
            ? 0
            : 1,
        submission: submission as CombinedAddState["submission"],
      },
    };
  });
  if (
    new Set(drafts.map((d) => d.id)).size !== drafts.length ||
    !drafts.some((d) => d.id === parsed.activeId)
  )
    throw new Error("The saved draft list is invalid.");
  return { version: 1, activeId: parsed.activeId, drafts };
}
