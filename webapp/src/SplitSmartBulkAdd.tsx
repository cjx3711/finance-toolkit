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
import { AccountState, useUserAccounts } from "./hooks/useAccounts";
import { friendName, SplitSmartFriend } from "./splitsmartApi";
import {
  SplitSmartExpense,
  SsBulkAddState,
  SsBulkAddStep,
  SsBulkExpenseRow,
  SplitType,
  SsCategory,
  flattenCategories,
} from "./components/splitsmartBulkAdd/splitsmartBulkAddTypes";
import { StepSsCsvInput } from "./components/splitsmartBulkAdd/StepSsCsvInput";
import { StepSsReview } from "./components/splitsmartBulkAdd/StepSsReview";
import { StepSsDuplicateCheck } from "./components/splitsmartBulkAdd/StepSsDuplicateCheck";
import { StepSsSummary } from "./components/splitsmartBulkAdd/StepSsSummary";

// --- Action types ---

export type SsBulkAddAction =
  | { type: "SS_SET_CSV_TEXT"; text: string }
  | { type: "SS_PARSE_CSV"; rows: SsBulkExpenseRow[]; errors: string[] }
  | { type: "SS_SET_STEP"; step: SsBulkAddStep }
  | { type: "SS_TOGGLE_SELECT"; id: string }
  | { type: "SS_SELECT_ALL" }
  | { type: "SS_DESELECT_ALL" }
  | { type: "SS_INVERT_SELECTION" }
  | { type: "SS_UPDATE_DESCRIPTION"; id: string; description: string }
  | { type: "SS_UPDATE_AMOUNT"; id: string; amount: number; currency: string }
  | {
      type: "SS_SET_ROW_CATEGORY";
      id: string;
      categoryId: number | null;
      categoryDisplay: string;
    }
  | {
      type: "SS_SET_ROW_FRIEND";
      id: string;
      friendId: string | null;
      friendDisplay: string;
    }
  | { type: "SS_SET_ROW_SPLIT_TYPE"; id: string; splitType: SplitType }
  | {
      type: "SS_SET_ROW_CUSTOM_PAYER";
      id: string;
      customPayer: "me" | "them";
    }
  | {
      type: "SS_SET_ROW_CUSTOM_SHARES";
      id: string;
      myShares: number;
      theirShares: number;
    }
  | {
      type: "SS_BULK_SET_CATEGORY";
      categoryId: number;
      categoryDisplay: string;
    }
  | {
      type: "SS_BULK_SET_FRIEND";
      friendId: string;
      friendDisplay: string;
    }
  | { type: "SS_BULK_SET_SPLIT_TYPE"; splitType: SplitType }
  | { type: "SS_TOGGLE_DUPLICATE_CHECKED"; id: string }
  | { type: "SS_SELECT_ALL_DUPLICATES" }
  | { type: "SS_DESELECT_ALL_DUPLICATES" }
  | {
      type: "SS_SET_DUPLICATE_MATCHES";
      matches: Map<string, SplitSmartExpense[]>;
    }
  | { type: "SS_SET_DUPLICATE_CHECK_LOADING"; loading: boolean }
  | { type: "SS_SET_DUPLICATE_CHECK_COMPLETE" };

// --- Initial state ---

const initialState: SsBulkAddState = {
  activeStep: 0,
  csvText: "",
  rows: [],
  selectedIds: new Set(),
  parseErrors: [],
  duplicateCheckedIds: new Set(),
  duplicateMatches: new Map(),
  isLoadingDuplicates: false,
  duplicateCheckComplete: false,
};

function updateRow(
  rows: SsBulkExpenseRow[],
  id: string,
  updater: (row: SsBulkExpenseRow) => SsBulkExpenseRow
): SsBulkExpenseRow[] {
  return rows.map((r) => (r._id === id ? updater(r) : r));
}

function reducer(state: SsBulkAddState, action: SsBulkAddAction): SsBulkAddState {
  switch (action.type) {
    case "SS_SET_CSV_TEXT":
      return { ...state, csvText: action.text };

    case "SS_PARSE_CSV":
      return {
        ...state,
        rows: action.rows,
        parseErrors: action.errors,
        selectedIds: new Set(action.rows.map((r) => r._id)),
        duplicateCheckedIds: new Set(),
        duplicateMatches: new Map(),
        duplicateCheckComplete: false,
      };

    case "SS_SET_STEP":
      return { ...state, activeStep: action.step };

    case "SS_TOGGLE_SELECT": {
      const next = new Set(state.selectedIds);
      if (next.has(action.id)) next.delete(action.id);
      else next.add(action.id);
      return { ...state, selectedIds: next };
    }

    case "SS_SELECT_ALL":
      return {
        ...state,
        selectedIds: new Set(state.rows.map((r) => r._id)),
      };

    case "SS_DESELECT_ALL":
      return { ...state, selectedIds: new Set() };

    case "SS_INVERT_SELECTION": {
      const inverted = new Set(
        state.rows.filter((r) => !state.selectedIds.has(r._id)).map((r) => r._id)
      );
      return { ...state, selectedIds: inverted };
    }

    case "SS_UPDATE_DESCRIPTION":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          description: action.description,
        })),
      };

    case "SS_UPDATE_AMOUNT":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          amount: action.amount,
          currency: action.currency.toUpperCase(),
        })),
      };

    case "SS_SET_ROW_CATEGORY":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          categoryId: action.categoryId,
          categoryDisplay: action.categoryDisplay,
        })),
      };

    case "SS_SET_ROW_FRIEND":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          friendId: action.friendId,
          friendDisplay: action.friendDisplay,
        })),
      };

    case "SS_SET_ROW_SPLIT_TYPE":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          splitType: action.splitType,
        })),
      };

    case "SS_SET_ROW_CUSTOM_PAYER":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          customPayer: action.customPayer,
        })),
      };

    case "SS_SET_ROW_CUSTOM_SHARES":
      return {
        ...state,
        rows: updateRow(state.rows, action.id, (r) => ({
          ...r,
          myShares: action.myShares,
          theirShares: action.theirShares,
        })),
      };

    case "SS_BULK_SET_CATEGORY":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? { ...r, categoryId: action.categoryId, categoryDisplay: action.categoryDisplay }
            : r
        ),
      };

    case "SS_BULK_SET_FRIEND":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id)
            ? { ...r, friendId: action.friendId, friendDisplay: action.friendDisplay }
            : r
        ),
      };

    case "SS_BULK_SET_SPLIT_TYPE":
      return {
        ...state,
        rows: state.rows.map((r) =>
          state.selectedIds.has(r._id) ? { ...r, splitType: action.splitType } : r
        ),
      };

    case "SS_TOGGLE_DUPLICATE_CHECKED": {
      const next = new Set(state.duplicateCheckedIds);
      if (next.has(action.id)) next.delete(action.id);
      else next.add(action.id);
      return { ...state, duplicateCheckedIds: next };
    }

    case "SS_SELECT_ALL_DUPLICATES":
      return {
        ...state,
        duplicateCheckedIds: new Set(
          state.rows
            .filter((r) => state.selectedIds.has(r._id))
            .map((r) => r._id)
        ),
      };

    case "SS_DESELECT_ALL_DUPLICATES":
      return { ...state, duplicateCheckedIds: new Set() };

    case "SS_SET_DUPLICATE_MATCHES":
      return { ...state, duplicateMatches: action.matches };

    case "SS_SET_DUPLICATE_CHECK_LOADING":
      return { ...state, isLoadingDuplicates: action.loading };

    case "SS_SET_DUPLICATE_CHECK_COMPLETE":
      return { ...state, duplicateCheckComplete: true };

    default:
      return state;
  }
}

// --- Component ---

const stepLabels = ["Paste CSV", "Review & Edit", "Check Duplicates", "Submit"];

export function SplitSmartBulkAdd() {
  const navigate = useNavigate();
  const { accountState } = useUserAccounts();
  const [state, dispatch] = useReducer(reducer, initialState);
  const [friends, setFriends] = useState<SplitSmartFriend[]>([]);
  const [categories, setCategories] = useState<SsCategory[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const {
    activeStep,
    csvText,
    rows,
    selectedIds,
    parseErrors,
    duplicateCheckedIds,
    duplicateMatches,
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
    if (!splitsmartAPIKey) return;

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
        setCategories(flatCategories);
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
          Bulk Add to SplitSmart
        </Typography>

        <Stepper activeStep={activeStep} alternativeLabel>
          {stepLabels.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {activeStep === 0 && (
          <StepSsCsvInput
            csvText={csvText}
            parseErrors={parseErrors}
            categories={categories}
            dispatch={dispatch}
          />
        )}

        {activeStep === 1 && (
          <StepSsReview
            rows={rows}
            selectedIds={selectedIds}
            categories={categories}
            friends={friends}
            dispatch={dispatch}
          />
        )}

        {activeStep === 2 && (
          <StepSsDuplicateCheck
            rows={rows.filter((r) => selectedIds.has(r._id))}
            duplicateCheckedIds={duplicateCheckedIds}
            duplicateMatches={duplicateMatches}
            isLoadingDuplicates={isLoadingDuplicates}
            duplicateCheckComplete={duplicateCheckComplete}
            dispatch={dispatch}
          />
        )}

        {activeStep === 3 && (
          <StepSsSummary
            rows={rows}
            selectedIds={selectedIds}
            duplicateCheckedIds={duplicateCheckedIds}
            dispatch={dispatch}
          />
        )}
      </Stack>
    </Container>
  );
}
