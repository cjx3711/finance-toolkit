import Typography from "@mui/material/Typography";
import { useEffect, useReducer, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  Step,
  StepLabel,
  Stepper,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import {
  AccountState,
  ToshlExpense,
  useUserAccounts,
} from "./hooks/useAccounts";
import { friendName, SplitSmartFriend } from "./splitsmartApi";
import {
  CombinedAddState,
  CombinedAddStep,
  CombinedRow,
  computeMatchStatusFor,
} from "./components/combinedAdd/combinedAddTypes";
import {
  SplitType,
  SplitSmartExpense,
  SsCategory,
  flattenCategories,
} from "./components/splitsmartBulkAdd/splitsmartBulkAddTypes";
import { BulkTagEntry } from "./components/bulkAdd/bulkAddTypes";
import { StepCombinedCsvInput } from "./components/combinedAdd/StepCombinedCsvInput";
import { StepCombinedReview } from "./components/combinedAdd/StepCombinedReview";
import { StepCombinedDuplicateCheck } from "./components/combinedAdd/StepCombinedDuplicateCheck";
import { StepCombinedSummary } from "./components/combinedAdd/StepCombinedSummary";
import { CombinedLlmPromptModal } from "./components/combinedAdd/CombinedLlmPromptModal";

// --- Actions ---

export type CombinedAddAction =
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
  | { type: "BULK_SET_TOSHL_CATEGORY"; categoryId: string; categoryDisplay: string }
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
  | { type: "SET_ROW_CUSTOM_SHARES"; id: string; myShares: number; theirShares: number }
  // SplitSmart bulk
  | { type: "BULK_SET_SPLITSMART"; enabled: boolean }
  | { type: "BULK_SET_FRIEND"; friendId: string; friendDisplay: string }
  | { type: "BULK_SET_SPLIT_TYPE"; splitType: SplitType }
  | { type: "BULK_SET_SS_CATEGORY"; categoryId: number; categoryDisplay: string }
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

const initialState: CombinedAddState = {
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
  updater: (row: CombinedRow) => CombinedRow
): CombinedRow[] {
  return rows.map((r) => (r._id === id ? updater(r) : r));
}

// Invariant: a row cannot be marked for SplitSmart unless it is also selected
// for Toshl. Strip splitsmartEnabled from any row not in selectedIds.
function enforceSelectionInvariant(
  rows: CombinedRow[],
  selectedIds: Set<string>
): CombinedRow[] {
  return rows.map((r) =>
    !selectedIds.has(r._id) && r.splitsmartEnabled
      ? { ...r, splitsmartEnabled: false }
      : r
  );
}

function reducer(
  state: CombinedAddState,
  action: CombinedAddAction
): CombinedAddState {
  switch (action.type) {
    case "SET_CSV_TEXT":
      return { ...state, csvText: action.text };

    case "PARSE_CSV":
      return {
        ...state,
        rows: action.rows,
        parseErrors: action.errors,
        selectedIds: new Set(action.rows.map((r) => r._id)),
        duplicateCheckedIds: new Set(),
        toshlDuplicateMatches: new Map(),
        ssDuplicateMatches: new Map(),
        duplicateCheckComplete: false,
      };

    case "SET_STEP":
      return { ...state, activeStep: action.step };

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
        state.rows.filter((r) => !state.selectedIds.has(r._id)).map((r) => r._id)
      );
      return {
        ...state,
        selectedIds: inverted,
        rows: enforceSelectionInvariant(state.rows, inverted),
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
          const newTags = action.tags.filter((t) => !existingIds.has(t.toshlId));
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
          return { ...r, splitsmartEnabled: !r.splitsmartEnabled };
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
            ? { ...r, splitsmartEnabled: action.enabled }
            : r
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
            : r
        ),
      };

    case "BULK_SET_SPLIT_TYPE":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? { ...r, splitType: action.splitType }
            : r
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
            : r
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
            .map((r) => r._id)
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

// --- Component ---

const stepLabels = ["Paste CSV", "Review & Edit", "Check Duplicates", "Submit"];

export function CombinedAdd() {
  const navigate = useNavigate();
  const { accountState, categories, allTags } = useUserAccounts();
  const [state, dispatch] = useReducer(reducer, initialState);
  const [friends, setFriends] = useState<SplitSmartFriend[]>([]);
  const [ssCategories, setSsCategories] = useState<SsCategory[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const {
    activeStep,
    csvText,
    rows,
    selectedIds,
    promptModalOpen,
    parseErrors,
    duplicateCheckedIds,
    toshlDuplicateMatches,
    ssDuplicateMatches,
    isLoadingDuplicates,
    duplicateCheckComplete,
  } = state;

  useEffect(() => {
    if (
      accountState === AccountState.INVALID ||
      accountState === AccountState.UNSET
    ) {
      navigate("/settings");
    }
  }, [accountState, navigate]);

  useEffect(() => {
    if (accountState !== AccountState.SET) return;

    const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");
    if (!splitsmartAPIKey) {
      setLoadingData(false);
      return;
    }

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${splitsmartAPIKey}`,
    };

    const fetchFriends = fetch("/api/splitsmart/friends", {
      method: "GET",
      headers,
    }).then((r) => r.json());

    const fetchCategories = fetch("/api/splitsmart/categories", {
      method: "GET",
      headers,
    }).then((r) => r.json());

    Promise.all([fetchFriends, fetchCategories])
      .then(([friendsData, categoriesData]) => {
        const friendList: SplitSmartFriend[] = friendsData.friends ?? [];
        friendList.sort((a, b) => {
          const aName = friendName(a);
          const bName = friendName(b);
          return aName.localeCompare(bName);
        });
        setFriends(friendList);

        const flatCategories = flattenCategories(
          categoriesData.categories ?? []
        );
        setSsCategories(flatCategories);
      })
      .catch(console.error)
      .finally(() => setLoadingData(false));
  }, [accountState]);

  if (loadingData && accountState === AccountState.SET) {
    return (
      <Container component="main" sx={{ mt: 4, mb: 4 }} maxWidth="lg">
        <Stack spacing={3} alignItems="center">
          <CircularProgress />
          <Typography>Loading friends and categories…</Typography>
        </Stack>
      </Container>
    );
  }

  return (
    <Container component="main" sx={{ mt: 4, mb: 4 }} maxWidth="lg">
      <Stack spacing={3}>
        <Box>
          <Button
            startIcon={<ArrowBackIcon />}
            size="small"
            onClick={() => navigate("/")}>
            Back
          </Button>
        </Box>

        <Typography variant="h4" component="h1">
          Add to Toshl + SplitSmart
        </Typography>

        <Stepper activeStep={activeStep} alternativeLabel>
          {stepLabels.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {activeStep === 0 && (
          <StepCombinedCsvInput
            csvText={csvText}
            parseErrors={parseErrors}
            categories={categories}
            allTags={allTags}
            ssCategories={ssCategories}
            dispatch={dispatch}
          />
        )}

        {activeStep === 1 && (
          <StepCombinedReview
            rows={rows}
            selectedIds={selectedIds}
            categories={categories}
            allTags={allTags}
            ssCategories={ssCategories}
            friends={friends}
            dispatch={dispatch}
          />
        )}

        {activeStep === 2 && (
          <StepCombinedDuplicateCheck
            rows={rows.filter((r) => selectedIds.has(r._id))}
            duplicateCheckedIds={duplicateCheckedIds}
            toshlDuplicateMatches={toshlDuplicateMatches}
            ssDuplicateMatches={ssDuplicateMatches}
            isLoadingDuplicates={isLoadingDuplicates}
            duplicateCheckComplete={duplicateCheckComplete}
            categories={categories}
            allTags={allTags}
            dispatch={dispatch}
          />
        )}

        {activeStep === 3 && (
          <StepCombinedSummary
            rows={rows}
            selectedIds={selectedIds}
            duplicateCheckedIds={duplicateCheckedIds}
            dispatch={dispatch}
          />
        )}
      </Stack>

      <CombinedLlmPromptModal
        open={promptModalOpen}
        onClose={() => dispatch({ type: "TOGGLE_PROMPT_MODAL" })}
        categories={categories}
        allTags={allTags}
        ssCategories={ssCategories}
      />
    </Container>
  );
}
