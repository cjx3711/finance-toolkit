import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { expenseTableSx } from "../expenseTable";
import EditIcon from "@mui/icons-material/Edit";
import { useMemo, useState } from "react";
import { formatAmount } from "../../currencyMinor";
import { useUserAccounts } from "../../hooks/useAccounts";
import { SplitEditor } from "./SplitEditor";
import { validSplit } from "./split";
import { formatTotalUSD, convertToUSD } from "../bulkAdd/currencyUtils";
import { useReviewRates } from "../bulkAdd/useReviewRates";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import { SsBulkAddAction } from "../../SplitSmartBulkAdd";
import { SsBulkExpenseRow, SsCategory } from "./splitsmartBulkAddTypes";
import { EditDescriptionModal } from "../bulkAdd/EditDescriptionModal";
import { EditAmountModal } from "../bulkAdd/EditAmountModal";
import { SsBulkActionToolbar } from "./SsBulkActionToolbar";
import { formatNumber } from "../../formatNumber";

interface StepSsReviewProps {
  rows: SsBulkExpenseRow[];
  selectedIds: Set<string>;
  categories: SsCategory[];
  friends: SplitSmartFriend[];
  dispatch: React.Dispatch<SsBulkAddAction>;
}

export function StepSsReview({
  rows,
  selectedIds,
  categories,
  friends,
  dispatch,
}: StepSsReviewProps) {
  const { currencyDecimals } = useUserAccounts();
  const [editDescriptionRow, setEditDescriptionRow] =
    useState<SsBulkExpenseRow | null>(null);
  const [editAmountRow, setEditAmountRow] =
    useState<SsBulkExpenseRow | null>(null);

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        id: c.id,
        label: c.parentName ? `${c.parentName} › ${c.name}` : c.name,
      })),
    [categories]
  );

  const friendOptions = useMemo(
    () =>
      friends.map((f) => ({
        id: f.id,
        label: friendName(f),
      })),
    [friends]
  );

  const allSelected = rows.length > 0 && selectedIds.size === rows.length;

  const selectedRows = useMemo(
    () => rows.filter((r) => selectedIds.has(r._id)),
    [rows, selectedIds]
  );

  const totalsByCurrency = useMemo(() => {
    const allMap = new Map<string, number>();
    for (const r of rows) {
      allMap.set(r.currency, (allMap.get(r.currency) ?? 0) + r.amount);
    }
    const selMap = new Map<string, number>();
    for (const r of selectedRows) {
      selMap.set(r.currency, (selMap.get(r.currency) ?? 0) + r.amount);
    }
    return { all: allMap, selected: selMap };
  }, [rows, selectedRows]);

  const ratesToUSD = useReviewRates(rows);

  const hasUnassigned = useMemo(() => {
    return Array.from(selectedIds).some((id) => {
      const row = rows.find((r) => r._id === id);
      return !row || row.categoryId === null || !validSplit(row);
    });
  }, [selectedIds, rows]);

  return (
    <Stack spacing={2}>
      <SsBulkActionToolbar
        selectedCount={selectedIds.size}
        rows={rows}
        selectedIds={selectedIds}
        categories={categories}
        friends={friends}
        dispatch={dispatch}
      />

      <Box sx={{ p: 1.5, bgcolor: "action.hover", borderRadius: 1 }}>
        <Typography variant="subtitle2" gutterBottom>
          {formatNumber(selectedIds.size)} of {formatNumber(rows.length)} selected
        </Typography>
        <Stack direction="row" gap={3} flexWrap="wrap">
          {Array.from(totalsByCurrency.selected.entries()).map(([curr, amt]) => {
            const usd = curr !== "USD" && ratesToUSD ? convertToUSD(amt, curr, ratesToUSD) : null;
            return (
              <Typography key={curr} variant="body2">
                {curr}: {formatAmount(amt, curr, currencyDecimals)}
                {usd !== null && (
                  <Typography component="span" variant="body2" color="text.secondary">
                    {" "}(~${formatNumber(usd, 2)} USD)
                  </Typography>
                )}
              </Typography>
            );
          })}
        </Stack>
        {ratesToUSD && (
          <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 500 }}>
            Estimated total (USD): {formatTotalUSD(totalsByCurrency.selected, ratesToUSD)}
            <Typography component="span" variant="body2" color="text.secondary">
              {" "}/ {formatTotalUSD(totalsByCurrency.all, ratesToUSD)} total
            </Typography>
          </Typography>
        )}
      </Box>

      <TableContainer>
        <Table sx={expenseTableSx} size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
                  inputProps={{ "aria-label": "Select all expenses" }}
                  checked={allSelected}
                  indeterminate={selectedIds.size > 0 && !allSelected}
                  onChange={() =>
                    dispatch({
                      type: allSelected ? "SS_DESELECT_ALL" : "SS_SELECT_ALL",
                    })
                  }
                />
              </TableCell>
              <TableCell>Date</TableCell>
              <TableCell>Description</TableCell>
              <TableCell align="right">Amount</TableCell>
              <TableCell sx={{ minWidth: 180 }}>Category</TableCell>
              <TableCell sx={{ minWidth: 360 }}>Friends and split</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row._id} hover>
                <TableCell padding="checkbox">
                  <Checkbox
                      inputProps={{ "aria-label": `Include ${row.description}` }}
                    checked={selectedIds.has(row._id)}
                    onChange={() =>
                      dispatch({ type: "SS_TOGGLE_SELECT", id: row._id })
                    }
                  />
                </TableCell>

                <TableCell sx={{ whiteSpace: "nowrap" }}>{row.date}</TableCell>

                <TableCell>
                  <Stack direction="row" alignItems="center" spacing={0.5}>
                    <Typography variant="body2">{row.description}</Typography>
                    <IconButton
                      size="small"
                      onClick={() => setEditDescriptionRow(row)}
                      aria-label="Edit description">
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </TableCell>

                <TableCell align="right">
                  <Stack
                    direction="row"
                    alignItems="center"
                    spacing={0.5}
                    sx={{ justifyContent: "flex-end", "@media (max-width: 1023px)": { justifyContent: "flex-start" } }}>
                    <Typography variant="body2">
                      {formatAmount(row.amount, row.currency, currencyDecimals)} {row.currency}
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() => setEditAmountRow(row)}
                      aria-label="Edit amount">
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </TableCell>

                <TableCell>
                  <Autocomplete
                    size="small"
                    options={categoryOptions}
                    getOptionLabel={(o) => o.label}
                    value={
                      row.categoryId !== null
                        ? (categoryOptions.find((o) => o.id === row.categoryId) ??
                          null)
                        : null
                    }
                    onChange={(_, value) =>
                      dispatch({
                        type: "SS_SET_ROW_CATEGORY",
                        id: row._id,
                        categoryId: value?.id ?? null,
                        categoryDisplay: value?.label ?? "",
                      })
                    }
                    sx={{ minWidth: 160 }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        variant="standard"
                        label="Category"
                        error={
                          selectedIds.has(row._id) && row.categoryId === null
                        }
                      />
                    )}
                  />
                </TableCell>

                <TableCell>
                  <SplitEditor
                    row={row}
                    options={friendOptions}
                    selected={selectedIds.has(row._id)}
                    dispatch={dispatch}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Stack direction="row" spacing={2}>
        <Button onClick={() => dispatch({ type: "SS_SET_STEP", step: 0 })}>
          Back
        </Button>
        <Button
          variant="contained"
          onClick={() => dispatch({ type: "SS_SET_STEP", step: 2 })}
          disabled={selectedIds.size === 0 || hasUnassigned}>
          Continue
        </Button>
      </Stack>

      {selectedIds.size === 0 && (
        <Typography variant="body2" color="error">
          Please select at least one expense to continue.
        </Typography>
      )}
      {selectedIds.size > 0 && hasUnassigned && (
        <Typography variant="body2" color="error">
          Each selected expense needs a category, at least one friend and a valid split.
        </Typography>
      )}

      <EditDescriptionModal
        open={editDescriptionRow !== null}
        onClose={() => setEditDescriptionRow(null)}
        currentValue={editDescriptionRow?.description ?? ""}
        onSave={(value) => {
          if (editDescriptionRow) {
            dispatch({
              type: "SS_UPDATE_DESCRIPTION",
              id: editDescriptionRow._id,
              description: value,
            });
          }
        }}
      />
      <EditAmountModal
        open={editAmountRow !== null}
        onClose={() => setEditAmountRow(null)}
        currentAmount={editAmountRow?.amount ?? 0}
        currentCurrency={editAmountRow?.currency ?? "USD"}
        onSave={(amount, currency) => {
          if (editAmountRow) {
            dispatch({
              type: "SS_UPDATE_AMOUNT",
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
