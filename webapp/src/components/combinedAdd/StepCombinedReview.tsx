import {
  Autocomplete,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Switch,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tooltip,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { EditCombinedCsvDialog } from "./EditCombinedCsvDialog";
import EditIcon from "@mui/icons-material/Edit";
import { memo, useCallback, useMemo, useState } from "react";
import { SplitEditor } from "../splitsmartBulkAdd/SplitEditor";
import { validSplit } from "../splitsmartBulkAdd/split";
import {
  ToshlCategory,
  ToshlTag,
  useUserAccounts,
} from "../../hooks/useAccounts";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import { formatAmount } from "../../currencyMinor";
import type { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import type { CombinedAddAction } from "./combinedAddReducer";
import {
  CombinedEditorBuffer,
  CombinedRow,
  isValidCombinedDate,
} from "./combinedAddTypes";
import { EditDescriptionModal } from "../bulkAdd/EditDescriptionModal";
import { EditAmountModal } from "../bulkAdd/EditAmountModal";
import { CombinedActionToolbar } from "./CombinedActionToolbar";
import { formatTotalUSD } from "../bulkAdd/currencyUtils";
import { useReviewRates } from "../bulkAdd/useReviewRates";
import { formatNumber } from "../../formatNumber";

interface StepCombinedReviewProps {
  canUndo: boolean;
  canRedo: boolean;
  editorBuffer: CombinedEditorBuffer | null;
  rows: CombinedRow[];
  includedIds: Set<string>;
  bulkIds: Set<string>;
  onAdd: (afterId: string | null) => void;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
  friends: SplitSmartFriend[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

type Option<T> = { id: T; label: string };

const editableTextSx = {
  display: "block",
  typography: "body2",
  textAlign: "left",
  whiteSpace: "nowrap",
  textDecoration: "underline dotted",
  textUnderlineOffset: "3px",
  "&:hover, &.Mui-focusVisible": { color: "primary.main" },
  "&.Mui-focusVisible": { outline: "2px solid" },
} as const;

// --- Memoized row ---------------------------------------------------------
// Each row is memoized so a dispatch that only changes one row (or the
// selection of one row) re-renders just that row, not the whole list. The
// reducer preserves object identity for untouched rows, and dispatch / the
// option arrays / the edit callbacks are all stable, so memo holds.

interface CombinedReviewRowProps {
  row: CombinedRow;
  isIncluded: boolean;
  isSelected: boolean;
  categoryOptions: Option<string>[];
  tagOptions: Option<string>[];
  ssCategoryOptions: Option<number>[];
  friendOptions: Option<string>[];
  dispatch: React.Dispatch<CombinedAddAction>;
  onRemove: (row: CombinedRow) => void;
  onEditDate: (row: CombinedRow) => void;
  onEditDescription: (row: CombinedRow) => void;
  onEditAmount: (row: CombinedRow) => void;
}

const CombinedReviewRow = memo(function CombinedReviewRow({
  row,
  isIncluded,
  isSelected,
  categoryOptions,
  tagOptions,
  ssCategoryOptions,
  friendOptions,
  dispatch,
  onRemove,
  onEditDate,
  onEditDescription,
  onEditAmount,
}: CombinedReviewRowProps) {
  const { currencyDecimals } = useUserAccounts();

  return (
    <Paper
      id={`review-${row._id}`}
      variant="outlined"
      sx={{
        p: 1.5,
        borderColor: isSelected ? "primary.main" : "divider",
        bgcolor: isSelected ? "action.selected" : "background.paper",
        scrollMarginBottom: 150,
      }}
    >
      {/* Line 1: Toshl row — three chunks that each wrap as a unit so the
          layout collapses cleanly on narrow / mobile screens. */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 1.5,
        }}
      >
        {/* Identity chunk: select / date / description / amount */}
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          useFlexGap
          flexWrap="wrap"
          sx={{ flex: "1 1 320px", minWidth: 0 }}
        >
          <Checkbox
            inputProps={{ "aria-label": `Select ${row.description}` }}
            checked={isSelected}
            onChange={() => dispatch({ type: "TOGGLE_SELECT", id: row._id })}
            sx={{ p: 0.5 }}
          />
          <Tooltip
            title={
              isIncluded ? "Exclude from submission" : "Include in submission"
            }
          >
            <Switch
              size="small"
              inputProps={{
                role: "switch",
                "aria-label": `Include ${row.description}`,
              }}
              checked={isIncluded}
              onChange={(_, included) =>
                dispatch({ type: "SET_INCLUDED", ids: [row._id], included })
              }
            />
          </Tooltip>
          <ButtonBase
            onClick={() => onEditDate(row)}
            aria-label={`Edit date: ${row.date}`}
            sx={{ ...editableTextSx, width: 84, flexShrink: 0 }}
          >
            {row.date}
          </ButtonBase>
          <ButtonBase
            onClick={() => onEditDescription(row)}
            aria-label={
              row.description
                ? `Edit description: ${row.description}`
                : "Add description"
            }
            title={row.description}
            sx={{
              ...editableTextSx,
              flex: "1 1 125px",
              minWidth: 0,
              whiteSpace: "normal",
              overflowWrap: "anywhere",
            }}
          >
            {row.description || "Add description"}
          </ButtonBase>
          <Stack direction="row" alignItems="center" spacing={0.5}>
            <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>
              {formatAmount(row.amount, row.currency, currencyDecimals)}{" "}
              {row.currency}
            </Typography>
            <IconButton
              size="small"
              onClick={() => onEditAmount(row)}
              aria-label="Edit amount"
            >
              <EditIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Stack>

        {/* Toshl chunk: category / tags / status */}
        <Box
          sx={{
            flex: "1 1 360px",
            minWidth: 240,
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            flexWrap: "wrap",
          }}
        >
          <Autocomplete
            size="small"
            options={categoryOptions}
            getOptionLabel={(o) => o.label}
            value={
              row.toshlCategoryId
                ? (categoryOptions.find((o) => o.id === row.toshlCategoryId) ??
                  null)
                : null
            }
            onChange={(_, value) =>
              dispatch({
                type: "SET_ROW_TOSHL_CATEGORY",
                id: row._id,
                categoryId: value?.id ?? null,
                categoryDisplay: value?.label ?? row.toshlCategoryDisplay,
              })
            }
            sx={{ flex: "1 1 150px", minWidth: 140 }}
            renderInput={(params) => (
              <TextField
                {...params}
                variant="standard"
                placeholder={row.toshlCategoryDisplay || "Toshl category"}
                error={isIncluded && row.toshlCategoryId === null}
              />
            )}
          />

          <Box sx={{ flex: "1 1 150px", minWidth: 140 }}>
            <Stack spacing={0.5}>
              {row.tags.length > 0 && (
                <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                  {row.tags.map((tag, idx) => (
                    <Chip
                      key={idx}
                      label={tag.display}
                      size="small"
                      color={tag.toshlId ? "default" : "warning"}
                      onDelete={() =>
                        dispatch({
                          type: "REMOVE_ROW_TAG",
                          rowId: row._id,
                          tagIndex: idx,
                        })
                      }
                    />
                  ))}
                </Box>
              )}
              <Autocomplete
                size="small"
                options={tagOptions.filter(
                  (opt) => !row.tags.some((t) => t.toshlId === opt.id),
                )}
                getOptionLabel={(o) => o.label}
                value={null}
                onChange={(_, value) => {
                  if (value) {
                    const existingIds = new Set(row.tags.map((t) => t.toshlId));
                    if (!existingIds.has(value.id)) {
                      dispatch({
                        type: "SET_ROW_TAGS",
                        id: row._id,
                        tags: [
                          ...row.tags,
                          { toshlId: value.id, display: value.label },
                        ],
                      });
                    }
                  }
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    variant="standard"
                    placeholder="Add tag"
                  />
                )}
              />
            </Stack>
          </Box>

          {!isIncluded && <Chip label="Excluded" size="small" />}
          {isIncluded &&
            (row.matchStatus !== "full" ||
              (row.splitsmartEnabled &&
                (!validSplit(row) || row.ssCategoryId === null))) && (
              <Chip
                label={
                  row.matchStatus === "none"
                    ? "Unmatched"
                    : row.matchStatus === "partial"
                      ? "Partial match"
                      : "SplitSmart incomplete"
                }
                color="warning"
                size="small"
              />
            )}
        </Box>

        {/* SplitSmart toggle chunk */}
        <FormControlLabel
          sx={{ m: 0, ml: "auto" }}
          control={
            <Switch
              size="small"
              inputProps={{ role: "switch" }}
              checked={row.splitsmartEnabled}
              disabled={!isIncluded}
              onChange={() =>
                dispatch({ type: "TOGGLE_SPLITSMART", id: row._id })
              }
            />
          }
          label={<Typography variant="body2">SplitSmart</Typography>}
        />
        <Tooltip title="Remove row">
          <IconButton
            size="small"
            color="error"
            aria-label={`Remove row: ${row.description}`}
            onClick={() => onRemove(row)}
          >
            <DeleteOutlineIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Line 2: SplitSmart sub-line */}
      {row.splitsmartEnabled && (
        <Box
          sx={{
            mt: 1.5,
            ml: { xs: 0, sm: "32px" },
            pl: 1.5,
            borderLeft: 3,
            borderColor: "primary.light",
          }}
        >
          <SplitEditor
            row={row}
            options={friendOptions}
            selected={isIncluded}
            dispatch={dispatch}
          >
            <Autocomplete
              size="small"
              options={ssCategoryOptions}
              getOptionLabel={(o) => o.label}
              value={
                row.ssCategoryId !== null
                  ? (ssCategoryOptions.find((o) => o.id === row.ssCategoryId) ??
                    null)
                  : null
              }
              onChange={(_, value) =>
                dispatch({
                  type: "SET_ROW_SS_CATEGORY",
                  id: row._id,
                  categoryId: value?.id ?? null,
                  categoryDisplay: value?.label ?? "",
                })
              }
              sx={{ flex: "1 1 200px", minWidth: 180 }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  variant="standard"
                  label="SplitSmart category"
                  placeholder={row.ssCategoryDisplay || undefined}
                  error={row.ssCategoryId === null}
                />
              )}
            />
          </SplitEditor>
        </Box>
      )}
    </Paper>
  );
});

export function StepCombinedReview({
  canUndo,
  canRedo,
  editorBuffer,
  rows,
  includedIds,
  bulkIds,
  onAdd,
  categories,
  allTags,
  ssCategories,
  friends,
  dispatch,
}: StepCombinedReviewProps) {
  const { currencyDecimals } = useUserAccounts();
  const [removeRow, setRemoveRow] = useState<CombinedRow | null>(null);
  const dateEditor = editorBuffer?.kind === "date" ? editorBuffer : null;
  const isDateValid =
    dateEditor !== null && isValidCombinedDate(dateEditor.value);
  const editDescriptionRow =
    editorBuffer?.kind === "description"
      ? rows.find((row) => row._id === editorBuffer.id)
      : undefined;
  const editAmountRow =
    editorBuffer?.kind === "amount"
      ? rows.find((row) => row._id === editorBuffer.id)
      : undefined;

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ id: c.id, label: c.name })),
    [categories],
  );
  const tagOptions = useMemo(
    () => allTags.map((t) => ({ id: t.id, label: t.name })),
    [allTags],
  );
  const ssCategoryOptions = useMemo(
    () =>
      ssCategories.map((c) => ({
        id: c.id,
        label: c.parentName ? `${c.parentName} › ${c.name}` : c.name,
      })),
    [ssCategories],
  );
  const friendOptions = useMemo(
    () =>
      friends.map((f) => ({
        id: f.id,
        label: friendName(f),
      })),
    [friends],
  );

  const includedRows = useMemo(
    () => rows.filter((r) => includedIds.has(r._id)),
    [rows, includedIds],
  );

  const totalsByCurrency = useMemo(() => {
    const selMap = new Map<string, number>();
    for (const r of includedRows) {
      selMap.set(r.currency, (selMap.get(r.currency) ?? 0) + r.amount);
    }
    return selMap;
  }, [includedRows]);

  const ratesToUSD = useReviewRates(rows);

  // An included row is incomplete if it has no Toshl category, or it is marked
  // for SplitSmart but is missing a friend or SplitSmart category.
  const hasIncomplete = useMemo(() => {
    return includedRows.some(
      (r) =>
        r.toshlCategoryId === null ||
        (r.splitsmartEnabled && (!validSplit(r) || r.ssCategoryId === null)),
    );
  }, [includedRows]);

  // Stable callbacks so the memoized rows don't re-render when sibling state
  // (e.g. the edit modals) changes.
  const handleEditDate = useCallback(
    (row: CombinedRow) =>
      dispatch({
        type: "SET_EDITOR_BUFFER",
        buffer: { kind: "date", id: row._id, value: row.date },
      }),
    [dispatch],
  );
  const handleEditDescription = useCallback(
    (row: CombinedRow) =>
      dispatch({
        type: "SET_EDITOR_BUFFER",
        buffer: { kind: "description", id: row._id, value: row.description },
      }),
    [dispatch],
  );
  const handleEditAmount = useCallback(
    (row: CombinedRow) =>
      dispatch({
        type: "SET_EDITOR_BUFFER",
        buffer: {
          kind: "amount",
          id: row._id,
          amount: row.amount.toString(),
          currency: row.currency,
        },
      }),
    [dispatch],
  );

  const splitsmartSelectedCount = includedRows.filter(
    (r) => r.splitsmartEnabled,
  ).length;
  const closeEditor = () =>
    dispatch({ type: "SET_EDITOR_BUFFER", buffer: null });

  return (
    <Stack spacing={2}>
      {rows.length === 0 ? (
        <Paper variant="outlined" sx={{ py: 5, px: 2 }}>
          <Stack alignItems="center" textAlign="center" spacing={1}>
            <ReceiptLongIcon color="primary" fontSize="large" />
            <Typography variant="h6" component="h2">
              No expenses yet
            </Typography>
            <Typography color="text.secondary" variant="body2">
              Add one or more expenses manually or import a CSV. You can mix
              both in this draft.
            </Typography>
          </Stack>
        </Paper>
      ) : (
        <>
          <Box sx={{ p: 1.5, bgcolor: "action.hover", borderRadius: 1 }}>
            <Typography variant="subtitle2" gutterBottom>
              {formatNumber(includedIds.size)} of {formatNumber(rows.length)}{" "}
              included · {formatNumber(splitsmartSelectedCount)} also to
              SplitSmart
            </Typography>
            <Stack direction="row" gap={3} flexWrap="wrap">
              {Array.from(totalsByCurrency.entries()).map(([curr, amt]) => (
                <Typography key={curr} variant="body2">
                  {curr}: {formatAmount(amt, curr, currencyDecimals)}
                </Typography>
              ))}
            </Stack>
            {ratesToUSD && (
              <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 500 }}>
                Estimated total (USD):{" "}
                {formatTotalUSD(totalsByCurrency, ratesToUSD)}
              </Typography>
            )}
          </Box>

          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            <FormControlLabel
              sx={{ ml: 0 }}
              control={
                <Checkbox
                  checked={bulkIds.size === rows.length}
                  indeterminate={bulkIds.size > 0 && bulkIds.size < rows.length}
                  onChange={(_, checked) =>
                    dispatch({ type: checked ? "SELECT_ALL" : "DESELECT_ALL" })
                  }
                />
              }
              label="Select all"
            />
            <Typography variant="body2" color="text.secondary">
              Check rows to edit together. Use the switch beside the date to
              include an expense.
            </Typography>
          </Stack>
          <Stack spacing={1.5}>
            {rows.map((row) => (
              <CombinedReviewRow
                key={row._id}
                row={row}
                isIncluded={includedIds.has(row._id)}
                isSelected={bulkIds.has(row._id)}
                categoryOptions={categoryOptions}
                tagOptions={tagOptions}
                ssCategoryOptions={ssCategoryOptions}
                friendOptions={friendOptions}
                dispatch={dispatch}
                onRemove={setRemoveRow}
                onEditDate={handleEditDate}
                onEditDescription={handleEditDescription}
                onEditAmount={handleEditAmount}
              />
            ))}
          </Stack>

          <Stack direction="row" gap={1} flexWrap="wrap">
            <Button
              variant="contained"
              onClick={() => dispatch({ type: "SET_STEP", step: 2 })}
              disabled={includedIds.size === 0 || hasIncomplete}
            >
              Continue
            </Button>
          </Stack>

          {includedIds.size === 0 && (
            <Typography variant="body2" color="error">
              Please include at least one expense to continue.
            </Typography>
          )}
          {includedIds.size > 0 && hasIncomplete && (
            <Typography variant="body2" color="error">
              Every included row needs a Toshl category, and every SplitSmart
              row needs a SplitSmart category, at least one friend and a valid
              split.
            </Typography>
          )}
        </>
      )}
      <CombinedActionToolbar
        canUndo={canUndo}
        canRedo={canRedo}
        selectedIds={bulkIds}
        onAdd={onAdd}
        rows={rows}
        includedIds={includedIds}
        categories={categories}
        allTags={allTags}
        ssCategories={ssCategories}
        friends={friends}
        dispatch={dispatch}
      />

      <Dialog
        open={removeRow !== null}
        onClose={() => setRemoveRow(null)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="remove-row-title"
      >
        <DialogTitle id="remove-row-title">Remove this row?</DialogTitle>
        <DialogContent>
          <Typography>{removeRow?.description}</Typography>
          {removeRow && (
            <Typography variant="body2" color="text.secondary">
              {removeRow.date} ·{" "}
              {formatAmount(
                removeRow.amount,
                removeRow.currency,
                currencyDecimals,
              )}{" "}
              {removeRow.currency}
            </Typography>
          )}
          <Typography sx={{ mt: 2 }}>
            This expense will be removed from the draft. You can restore it with
            Undo.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setRemoveRow(null)}>
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (removeRow)
                dispatch({ type: "REMOVE_ROW", id: removeRow._id });
              setRemoveRow(null);
            }}
          >
            Remove row
          </Button>
        </DialogActions>
      </Dialog>
      {editorBuffer?.kind === "csv" && (
        <EditCombinedCsvDialog
          value={editorBuffer.value}
          rows={rows}
          categories={categories}
          allTags={allTags}
          ssCategories={ssCategories}
          dispatch={dispatch}
        />
      )}
      {dateEditor && (
        <Dialog
          open
          onClose={closeEditor}
          maxWidth="xs"
          fullWidth
          aria-labelledby="edit-date-title"
        >
          <Box
            component="form"
            onSubmit={(event) => {
              event.preventDefault();
              if (isDateValid) {
                dispatch({
                  type: "UPDATE_DATE",
                  id: dateEditor.id,
                  date: dateEditor.value,
                });
              }
            }}
          >
            <DialogTitle id="edit-date-title">Edit date</DialogTitle>
            <DialogContent>
              <TextField
                autoFocus
                fullWidth
                label="Date"
                placeholder="yyyy-mm-dd"
                helperText={
                  isDateValid
                    ? "yyyy-mm-dd"
                    : "Enter a valid date in yyyy-mm-dd format."
                }
                error={!isDateValid && dateEditor.value.length >= 10}
                value={dateEditor.value}
                onChange={(event) =>
                  dispatch({
                    type: "SET_EDITOR_BUFFER",
                    buffer: { ...dateEditor, value: event.target.value },
                  })
                }
                margin="dense"
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={closeEditor}>Cancel</Button>
              <Button variant="contained" type="submit" disabled={!isDateValid}>
                Save
              </Button>
            </DialogActions>
          </Box>
        </Dialog>
      )}
      <EditDescriptionModal
        open={!!editDescriptionRow}
        draftValue={
          editorBuffer?.kind === "description" ? editorBuffer.value : undefined
        }
        onDraftChange={(value) => {
          if (editorBuffer?.kind === "description")
            dispatch({
              type: "SET_EDITOR_BUFFER",
              buffer: { ...editorBuffer, value },
            });
        }}
        onClose={closeEditor}
        currentValue={editDescriptionRow?.description ?? ""}
        onSave={(value) => {
          if (editDescriptionRow) {
            dispatch({
              type: "UPDATE_DESCRIPTION",
              id: editDescriptionRow._id,
              description: value,
            });
          }
        }}
      />
      <EditAmountModal
        open={!!editAmountRow}
        draftAmount={
          editorBuffer?.kind === "amount" ? editorBuffer.amount : undefined
        }
        draftCurrency={
          editorBuffer?.kind === "amount" ? editorBuffer.currency : undefined
        }
        onDraftChange={(amount, currency) => {
          if (editorBuffer?.kind === "amount")
            dispatch({
              type: "SET_EDITOR_BUFFER",
              buffer: { ...editorBuffer, amount, currency },
            });
        }}
        onClose={closeEditor}
        currentAmount={editAmountRow?.amount ?? 0}
        currentCurrency={editAmountRow?.currency ?? "USD"}
        onSave={(amount, currency) => {
          if (editAmountRow) {
            dispatch({
              type: "UPDATE_AMOUNT",
              id: editAmountRow._id,
              amount,
              currency,
            });
          }
        }}
      />
    </Stack>
  );
}
