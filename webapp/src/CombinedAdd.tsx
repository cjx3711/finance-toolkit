import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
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

const stepLabels = ["Paste CSV", "Review & Edit", "Check Duplicates", "Submit"];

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
            onClick={() => navigate("/")}
          >
            Back
          </Button>
        </Box>

        <Typography variant="h4" component="h1">
          Add to Toshl + SplitSmart
        </Typography>

        <CombinedDraftToolbar
          {...drafts}
          busy={submitting}
          onImport={() => dispatch({ type: "SET_STEP", step: 0 })}
        />

        <Stepper activeStep={activeStep} alternativeLabel>
          {stepLabels.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {activeStep === 0 && (
          <StepCombinedCsvInput
            key={active.id}
            existingRowCount={rows.length}
            onImport={drafts.importRows}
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
            key={active.id}
            canUndo={state.undoStack.length > 0}
            canRedo={state.redoStack.length > 0}
            editorBuffer={state.editorBuffer}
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
            key={active.id}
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
