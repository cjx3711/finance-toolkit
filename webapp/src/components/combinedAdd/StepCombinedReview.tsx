import {
  Autocomplete,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tooltip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { EditCombinedCsvDialog } from "./EditCombinedCsvDialog";
import EditIcon from "@mui/icons-material/Edit";
import { memo, useCallback, useMemo, useState } from "react";
import {
  ToshlCategory,
  ToshlTag,
  useUserAccounts,
} from "../../hooks/useAccounts";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import { decimalsFor, formatMinorAmount, formatAmount } from "../../currencyMinor";
import {
  SsCategory,
  SplitType,
  computeSplitShares,
} from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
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
  selectedIds: Set<string>;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
  friends: SplitSmartFriend[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

type Option<T> = { id: T; label: string };

const SPLIT_OPTIONS: { value: SplitType; label: string }[] = [
  { value: "i_paid_50_50", label: "I paid, 50:50 split" },
  { value: "they_paid_50_50", label: "They paid, 50:50 split" },
  { value: "they_owe_me_all", label: "Other party owes me everything" },
  { value: "i_owe_them_all", label: "I owe other party everything" },
  { value: "custom", label: "Custom" },
];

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
  const decimals = decimalsFor(row.currency, currencyDecimals);
  const shares = computeSplitShares(row, decimals);

  return (
    <Paper variant="outlined" sx={{ p: 1.5, opacity: isSelected ? 1 : 0.55 }}>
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
          sx={{ flex: "1 1 280px", minWidth: 240 }}
        >
          <Checkbox
            checked={isSelected}
            onChange={() => dispatch({ type: "TOGGLE_SELECT", id: row._id })}
            sx={{ p: 0.5 }}
          />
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
              row.description ? `Edit description: ${row.description}` : "Add description"
            }
            title={row.description}
            sx={{
              ...editableTextSx,
              flexGrow: 1,
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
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
                error={isSelected && row.toshlCategoryId === null}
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

          {(row.matchStatus !== "full" ||
            (row.splitsmartEnabled &&
              (row.friendId === null || row.ssCategoryId === null))) && (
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
            <Checkbox
              checked={row.splitsmartEnabled}
              disabled={!isSelected}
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
            ml: "32px",
            pl: 1.5,
            borderLeft: 3,
            borderColor: "primary.light",
          }}
        >
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="flex-end"
            flexWrap="wrap"
            useFlexGap
          >
            <Autocomplete
              size="small"
              options={friendOptions}
              getOptionLabel={(o) => o.label}
              value={
                row.friendId !== null
                  ? (friendOptions.find((o) => o.id === row.friendId) ?? null)
                  : null
              }
              onChange={(_, value) =>
                dispatch({
                  type: "SET_ROW_FRIEND",
                  id: row._id,
                  friendId: value?.id ?? null,
                  friendDisplay: value?.label ?? "",
                })
              }
              sx={{ flex: "1 1 180px", minWidth: 160 }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  variant="standard"
                  label="Friend"
                  error={row.friendId === null}
                />
              )}
            />

            <TextField
              select
              size="small"
              variant="standard"
              label="Split"
              value={row.splitType}
              onChange={(e) =>
                dispatch({
                  type: "SET_ROW_SPLIT_TYPE",
                  id: row._id,
                  splitType: e.target.value as SplitType,
                })
              }
              sx={{ flex: "1 1 200px", minWidth: 180 }}
            >
              {SPLIT_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </TextField>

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

            <Typography
              variant="body2"
              sx={{ alignSelf: "center", whiteSpace: "nowrap", ml: "auto" }}
            >
              Your share: {formatMinorAmount(shares.meOwedMinor, decimals)}{" "}
              {row.currency}
            </Typography>
          </Stack>

          {row.splitType === "custom" && (
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="flex-end"
              sx={{ mt: 1 }}
              flexWrap="wrap"
              useFlexGap
            >
              <TextField
                select
                size="small"
                variant="standard"
                label="Payer"
                value={row.customPayer}
                onChange={(e) =>
                  dispatch({
                    type: "SET_ROW_CUSTOM_PAYER",
                    id: row._id,
                    customPayer: e.target.value as "me" | "them",
                  })
                }
                sx={{ width: 120 }}
              >
                <MenuItem value="me">Me</MenuItem>
                <MenuItem value="them">
                  {row.friendDisplay || "Friend"}
                </MenuItem>
              </TextField>
              <TextField
                size="small"
                variant="standard"
                label="My shares"
                type="number"
                value={row.myShares}
                onChange={(e) =>
                  dispatch({
                    type: "SET_ROW_CUSTOM_SHARES",
                    id: row._id,
                    myShares: Math.max(0, Number(e.target.value)),
                    theirShares: row.theirShares,
                  })
                }
                inputProps={{ min: 0, step: 1 }}
                sx={{ width: 90 }}
              />
              <TextField
                size="small"
                variant="standard"
                label="Their shares"
                type="number"
                value={row.theirShares}
                onChange={(e) =>
                  dispatch({
                    type: "SET_ROW_CUSTOM_SHARES",
                    id: row._id,
                    myShares: row.myShares,
                    theirShares: Math.max(0, Number(e.target.value)),
                  })
                }
                inputProps={{ min: 0, step: 1 }}
                sx={{ width: 90 }}
              />
            </Stack>
          )}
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
  selectedIds,
  categories,
  allTags,
  ssCategories,
  friends,
  dispatch,
}: StepCombinedReviewProps) {
  const { currencyDecimals } = useUserAccounts();
  const [removeRow, setRemoveRow] = useState<CombinedRow | null>(null);
  const dateEditor = editorBuffer?.kind === "date" ? editorBuffer : null;
  const isDateValid = dateEditor !== null && isValidCombinedDate(dateEditor.value);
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

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.has(r._id)),
    [rows, selectedIds],
  );

  const totalsByCurrency = useMemo(() => {
    const selMap = new Map<string, number>();
    for (const r of selectedRows) {
      selMap.set(r.currency, (selMap.get(r.currency) ?? 0) + r.amount);
    }
    return selMap;
  }, [selectedRows]);

  const ratesToUSD = useReviewRates(rows);

  // A selected row is incomplete if it has no Toshl category, or it is marked
  // for SplitSmart but is missing a friend or SplitSmart category.
  const hasIncomplete = useMemo(() => {
    return selectedRows.some(
      (r) =>
        r.toshlCategoryId === null ||
        (r.splitsmartEnabled &&
          (r.friendId === null || r.ssCategoryId === null)),
    );
  }, [selectedRows]);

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

  const splitsmartSelectedCount = selectedRows.filter(
    (r) => r.splitsmartEnabled,
  ).length;
  const closeEditor = () => dispatch({ type: "SET_EDITOR_BUFFER", buffer: null });

  return (
    <Stack spacing={2}>
      <CombinedActionToolbar
        canUndo={canUndo}
        canRedo={canRedo}
        selectedCount={selectedIds.size}
        rows={rows}
        selectedIds={selectedIds}
        categories={categories}
        allTags={allTags}
        ssCategories={ssCategories}
        friends={friends}
        dispatch={dispatch}
      />

      <Box sx={{ p: 1.5, bgcolor: "action.hover", borderRadius: 1 }}>
        <Typography variant="subtitle2" gutterBottom>
          {formatNumber(selectedIds.size)} of {formatNumber(rows.length)} selected ·{" "}
          {formatNumber(splitsmartSelectedCount)} also to SplitSmart
        </Typography>
        <Stack direction="row" spacing={3} flexWrap="wrap">
          {Array.from(totalsByCurrency.entries()).map(([curr, amt]) => (
            <Typography key={curr} variant="body2">
              {curr}: {formatAmount(amt, curr, currencyDecimals)}
            </Typography>
          ))}
        </Stack>
        {ratesToUSD && (
          <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 500 }}>
            Estimated total (USD): {formatTotalUSD(totalsByCurrency, ratesToUSD)}
          </Typography>
        )}
      </Box>

      <Stack spacing={1.5}>
        {rows.map((row) => (
          <CombinedReviewRow
            key={row._id}
            row={row}
            isSelected={selectedIds.has(row._id)}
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

      <Stack direction="row" spacing={2}>
        <Button onClick={() => dispatch({ type: "SET_STEP", step: 0 })}>
          Back
        </Button>
        <Button
          variant="contained"
          onClick={() => dispatch({ type: "SET_STEP", step: 2 })}
          disabled={selectedIds.size === 0 || hasIncomplete}
        >
          Continue
        </Button>
      </Stack>

      {selectedIds.size === 0 && (
        <Typography variant="body2" color="error">
          Please select at least one expense to continue.
        </Typography>
      )}
      {selectedIds.size > 0 && hasIncomplete && (
        <Typography variant="body2" color="error">
          Every selected row needs a Toshl category, and every SplitSmart row
          needs a friend and a SplitSmart category.
        </Typography>
      )}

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
                  isDateValid ? "yyyy-mm-dd" : "Enter a valid date in yyyy-mm-dd format."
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
