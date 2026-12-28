import { useCallback, useEffect, useRef, useState } from "react";
import {
  CombinedAddAction,
  combinedAddReducer,
  initialState,
} from "./combinedAddReducer";
import { CombinedRow } from "./combinedAddTypes";
import {
  DRAFT_STORAGE_KEY,
  DraftCollection,
  deserializeDrafts,
  emptyCollection,
  newDraft,
  serializeDrafts,
} from "./combinedDrafts";

function load() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    return {
      collection: raw ? deserializeDrafts(raw) : emptyCollection(),
      raw,
      error: "",
      blocked: false,
    };
  } catch (error) {
    return {
      collection: emptyCollection(),
      raw,
      error: `Drafts could not be loaded: ${String(error)}`,
      blocked: true,
    };
  }
}

export function useCombinedDrafts() {
  const [loaded] = useState(load);
  const [collection, setCollection] = useState(loaded.collection);
  const [saveError, setSaveError] = useState(loaded.error);
  const current = useRef(collection);
  const lastSaved = useRef(loaded.raw);
  const dirty = useRef(false);

  // Persist inside each edit handler, before navigation or closing can discard it.
  const commit = useCallback(
    (next: DraftCollection) => {
      current.current = next;
      setCollection(next);
      dirty.current = true;
      try {
        if (loaded.blocked)
          throw new Error(
            "Existing drafts could not be read. Reload after recovering the stored data; it will not be overwritten.",
          );
        if (localStorage.getItem(DRAFT_STORAGE_KEY) !== lastSaved.current)
          throw new Error(
            "Drafts changed in another tab. Download your draft before reloading to avoid overwriting those changes.",
          );
        const raw = serializeDrafts(next);
        localStorage.setItem(DRAFT_STORAGE_KEY, raw);
        lastSaved.current = raw;
        dirty.current = false;
        setSaveError("");
        return true;
      } catch (error) {
        setSaveError(
          `Draft not saved: ${String(error)}. Keep this tab open or download a backup.`,
        );
        return false;
      }
    },
    [loaded.blocked],
  );

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);

  const dispatch = useCallback(
    (action: CombinedAddAction) => {
      const previous = current.current;
      const selectionOnly =
        action.type === "TOGGLE_SELECT" ||
        action.type === "SELECT_ALL" ||
        action.type === "DESELECT_ALL" ||
        action.type === "INVERT_SELECTION" ||
        action.type === "SELECT_MATCHING";
      const next = {
        ...previous,
        drafts: previous.drafts.map((draft) =>
          draft.id === collection.activeId
            ? {
                ...draft,
                updatedAt: selectionOnly
                  ? draft.updatedAt
                  : new Date().toISOString(),
                state: combinedAddReducer(draft.state, action),
              }
            : draft,
        ),
      };
      if (!selectionOnly) return commit(next);
      // Checking a box shouldn't serialize the entire collection and undo history.
      current.current = next;
      setCollection(next);
      return true;
    },
    [commit, collection.activeId],
  );

  const active = collection.drafts.find(
    (draft) => draft.id === collection.activeId,
  );
  if (!active) throw new Error("Active draft is missing.");
  const switchDraft = (id: string) => {
    if (!current.current.drafts.some((draft) => draft.id === id)) return;
    commit({ ...current.current, activeId: id });
  };
  const createDraft = () => {
    const draft = newDraft();
    commit({
      ...current.current,
      activeId: draft.id,
      drafts: [...current.current.drafts, draft],
    });
  };
  const renameDraft = (name: string) =>
    commit({
      ...current.current,
      drafts: current.current.drafts.map((draft) =>
        draft.id === current.current.activeId ? { ...draft, name } : draft,
      ),
    });
  const deleteDraft = () => {
    const drafts = current.current.drafts.filter(
      (draft) => draft.id !== current.current.activeId,
    );
    if (drafts.length === 0) drafts.push(newDraft());
    commit({ version: 1, activeId: drafts[0].id, drafts });
  };
  const importRows = (rows: CombinedRow[], mode: "add" | "replace" | "new") => {
    const previous = current.current;
    const active = previous.drafts.find(
      (draft) => draft.id === previous.activeId,
    );
    if (!active) return;
    if (mode === "add" && !active.state.submission) {
      dispatch({ type: "IMPORT_ROWS", rows, mode: "add" });
    } else {
      // Keep the current draft as a backup even when replacing its rows.
      const state = combinedAddReducer(initialState, {
        type: "IMPORT_ROWS",
        rows,
        mode: "replace",
      });
      const draft = newDraft(
        state,
        mode === "replace" ? `${active.name} (replacement)` : "Imported draft",
      );
      commit({
        ...previous,
        activeId: draft.id,
        drafts: [
          ...previous.drafts.map((existing) =>
            existing.id === active.id && !existing.state.submission
              ? {
                  ...existing,
                  state: {
                    ...existing.state,
                    activeStep: 1 as const,
                    csvText: "",
                    parseErrors: [],
                  },
                }
              : existing,
          ),
          draft,
        ],
      });
    }
  };
  const downloadBackup = () => {
    const url = URL.createObjectURL(
      new Blob([serializeDrafts(current.current)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "finance-toolkit-drafts.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  return {
    collection,
    active,
    dispatch,
    saveError,
    switchDraft,
    createDraft,
    renameDraft,
    deleteDraft,
    importRows,
    downloadBackup,
  };
}
