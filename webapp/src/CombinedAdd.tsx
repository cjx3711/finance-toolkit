import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ExpenseForm } from "./components/combinedAdd/ExpenseForm";
import {
  ExpenseBuffer,
  expenseBuffer,
} from "./components/combinedAdd/combinedAddTypes";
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
  SsCategory,
  flattenCategories,
} from "./components/splitsmartBulkAdd/splitsmartBulkAddTypes";
import { useCombinedDrafts } from "./components/combinedAdd/useCombinedDrafts";
import { CombinedDraftToolbar } from "./components/combinedAdd/CombinedDraftToolbar";

import { StepCombinedCsvInput } from "./components/combinedAdd/StepCombinedCsvInput";
import { StepCombinedReview } from "./components/combinedAdd/StepCombinedReview";
import { StepCombinedDuplicateCheck } from "./components/combinedAdd/StepCombinedDuplicateCheck";
import { StepCombinedSummary } from "./components/combinedAdd/StepCombinedSummary";
import { CombinedLlmPromptModal } from "./components/combinedAdd/CombinedLlmPromptModal";

// --- Component ---

const stepLabels = ["Expenses", "Check duplicates", "Submit"];

export function CombinedAdd() {
  const navigate = useNavigate();
  const { accountState, categories, allTags, loadUserAccounts } =
    useUserAccounts();
  const drafts = useCombinedDrafts();
  const { active, dispatch } = drafts;
  const state = active.state;
  const [submitting, setSubmitting] = useState(false);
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

  const showFirstAddition = (id: string) => {
    requestAnimationFrame(() => {
      document
        .getElementById(`review-${id}`)
        ?.scrollIntoView({ block: "nearest" });
    });
  };
  const includedRows = useMemo(
    () => rows.filter((r) => selectedIds.has(r._id)),
    [rows, selectedIds],
  );
  const buffer =
    state.editorBuffer?.kind === "expense" ? state.editorBuffer : undefined;
  const updateForm = (buffer: ExpenseBuffer | null) =>
    dispatch({ type: "SET_EDITOR_BUFFER", buffer });
  const openForm = (afterId: string | null) => {
    const anchor = rows.find((row) => row._id === afterId);
    updateForm(
      expenseBuffer(
        anchor?.date ?? format(new Date(), "yyyy-MM-dd"),
        anchor?.currency ?? "SGD",
        afterId,
      ),
    );
  };

  useEffect(() => {
    if (accountState === AccountState.UNSET) {
      void loadUserAccounts().then((ready) => {
        if (!ready) navigate("/settings");
      });
    } else if (accountState === AccountState.INVALID) {
      navigate("/settings");
    }
  }, [accountState, loadUserAccounts, navigate]);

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
          categoriesData.categories ?? [],
        );
        setSsCategories(flatCategories);
      })
      .catch(console.error)
      .finally(() => setLoadingData(false));
  }, [accountState]);

  if (loadingData || accountState !== AccountState.SET) {
    return (
      <Container
        component="main"
        sx={{ mt: { xs: 1.5, sm: 3 }, mb: 4 }}
        maxWidth="lg"
      >
        <Stack spacing={3} alignItems="center">
          <CircularProgress />
          <Typography>Loading friends and categories…</Typography>
        </Stack>
      </Container>
    );
  }

  return (
    <Container
      component="main"
      sx={{ mt: { xs: 1.5, sm: 3 }, mb: 4 }}
      maxWidth="lg"
    >
      <Stack spacing={2}>
        <Box>
          <Button
            startIcon={<ArrowBackIcon />}
            size="small"
            onClick={() => navigate("/")}
          >
            Back
          </Button>
        </Box>

        <Typography
          variant="h4"
          component="h1"
          sx={{ fontSize: { xs: "1.55rem", sm: "2.125rem" } }}
        >
          Add to Toshl + SplitSmart
        </Typography>

        <CombinedDraftToolbar {...drafts} busy={submitting} />

        <Stepper activeStep={Math.max(0, activeStep - 1)} alternativeLabel>
          {stepLabels.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {activeStep === 0 && (
          <StepCombinedCsvInput
            key={`import-${active.id}`}
            existingRowCount={rows.length}
            onImport={(rows, mode) => {
              drafts.importRows(rows, mode);
              showFirstAddition(rows[0]._id);
            }}
            csvText={csvText}
            parseErrors={parseErrors}
            categories={categories}
            allTags={allTags}
            ssCategories={ssCategories}
            dispatch={dispatch}
          />
        )}

        {buffer && (
          <ExpenseForm
            key={`manual-${active.id}`}
            buffer={buffer}
            onChange={updateForm}
            onCancel={() => updateForm(null)}
            friends={friends}
            ssCategories={ssCategories}
            afterDescription={
              rows.find((row) => row._id === buffer.afterId)?.description
            }
            onSave={(row) => {
              const next = buffer.addAnother
                ? expenseBuffer(
                    row.date,
                    row.currency,
                    buffer.afterId ? row._id : null,
                    true,
                  )
                : null;
              dispatch({
                type: "ADD_EXPENSE",
                row,
                afterId: buffer.afterId,
                next,
              });
              showFirstAddition(row._id);
            }}
          />
        )}

        {activeStep <= 1 && (
          <StepCombinedReview
            key={active.id}
            canUndo={state.undoStack.length > 0}
            canRedo={state.redoStack.length > 0}
            editorBuffer={state.editorBuffer}
            rows={rows}
            includedIds={selectedIds}
            bulkIds={state.bulkIds}
            onAdd={openForm}
            categories={categories}
            allTags={allTags}
            ssCategories={ssCategories}
            friends={friends}
            dispatch={dispatch}
          />
        )}

        {activeStep === 2 && (
          <StepCombinedDuplicateCheck
            key={active.id}
            rows={includedRows}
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
            key={active.id}
            submission={state.submission}
            onSubmittingChange={setSubmitting}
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
