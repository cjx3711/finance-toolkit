import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { expenseTableSx } from "../expenseTable";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useCallback, useEffect, useState } from "react";
import {
  ToshlCategory,
  ToshlExpense,
  ToshlTag,
  useUserAccounts,
} from "../../hooks/useAccounts";
import type { CombinedAddAction } from "./combinedAddReducer";
import { CombinedRow } from "./combinedAddTypes";
import {
  SplitSmartExpense,
  SsBulkExpenseRow,
} from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import { BulkExpenseRow } from "../bulkAdd/bulkAddTypes";
import {
  amountsMatch,
  fetchRatesToUSD,
  findDuplicates,
} from "../bulkAdd/currencyUtils";
import {
  decimalsFor,
  fromMinorNumber,
  formatAmount,
} from "../../currencyMinor";
import { DuplicateDetailsModal } from "../bulkAdd/DuplicateDetailsModal";
import { SsDuplicateDetailsModal } from "../splitsmartBulkAdd/SsDuplicateDetailsModal";
import { ExchangeRatesModal } from "../bulkAdd/ExchangeRatesModal";
import { formatNumber } from "../../formatNumber";

interface StepCombinedDuplicateCheckProps {
  rows: CombinedRow[];
  duplicateCheckedIds: Set<string>;
  toshlDuplicateMatches: Map<string, ToshlExpense[]>;
  ssDuplicateMatches: Map<string, SplitSmartExpense[]>;
  isLoadingDuplicates: boolean;
  duplicateCheckComplete: boolean;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Adapters so we can reuse the Toshl/SplitSmart duplicate utilities and modals.
function toBulkRow(r: CombinedRow): BulkExpenseRow {
  return {
    _id: r._id,
    date: r.date,
    description: r.description,
    amount: r.amount,
    currency: r.currency,
    categoryId: r.toshlCategoryId,
    categoryDisplay: r.toshlCategoryDisplay,
    tags: r.tags,
    matchStatus: r.matchStatus,
  };
}

function toSsRow(r: CombinedRow): SsBulkExpenseRow {
  return {
    ...r,
    categoryId: r.ssCategoryId,
    categoryDisplay: r.ssCategoryDisplay,
  };
}

export function StepCombinedDuplicateCheck({
  rows,
  duplicateCheckedIds,
  toshlDuplicateMatches,
  ssDuplicateMatches,
  isLoadingDuplicates,
  duplicateCheckComplete,
  categories,
  allTags,
  dispatch,
}: StepCombinedDuplicateCheckProps) {
  const { currencyDecimals } = useUserAccounts();
  const [toshlModalRow, setToshlModalRow] = useState<CombinedRow | null>(null);
  const [ssModalRow, setSsModalRow] = useState<CombinedRow | null>(null);
  const [ratesModalOpen, setRatesModalOpen] = useState(false);
  const [ratesStatus, setRatesStatus] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");
  const [ratesLoaded, setRatesLoaded] = useState<Map<string, number> | null>(
    null,
  );

  const [failed, setFailed] = useState(false);
  const runDuplicateCheck = useCallback(
    async (signal: AbortSignal) => {
      if (rows.length === 0) {
        dispatch({ type: "SET_DUPLICATE_CHECK_LOADING", loading: false });
        dispatch({ type: "SET_DUPLICATE_CHECK_COMPLETE" });
        return;
      }

      const dates = rows.map((r) => r.date).sort();
      const minDate = addDays(dates[0], -2);
      const maxDate = addDays(dates[dates.length - 1], 2);

      dispatch({ type: "SET_DUPLICATE_CHECK_LOADING", loading: true });

      const toshlAPIKey = localStorage.getItem("toshlAPIKey");
      const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");
      const ssRows = rows.filter((r) => r.splitsmartEnabled);

      try {
        // --- Fetch existing Toshl entries (all rows) ---
        let existingToshl: ToshlExpense[] = [];
        if (toshlAPIKey) {
          const res = await fetch(
            `/api/toshl/entries?type=expense&from=${minDate}&to=${maxDate}&per_page=500`,
            {
              method: "GET",
              signal,
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${toshlAPIKey}`,
              },
            },
          );
          const data = await res.json();
          if (!res.ok || !Array.isArray(data))
            throw new Error("Toshl lookup failed");
          existingToshl = data;
        }

        // --- Fetch existing SplitSmart expenses (only if needed) ---
        let existingSs: SplitSmartExpense[] = [];
        if (splitsmartAPIKey && ssRows.length > 0) {
          const res = await fetch(
            // is_payment=0: a settle-up is not spending, so it can never be a
            // duplicate of a bill being added.
            `/api/splitsmart/expenses?dated_after=${minDate}&dated_before=${maxDate}&is_payment=0&limit=500`,
            {
              method: "GET",
              signal,
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${splitsmartAPIKey}`,
              },
            },
          );
          const data = await res.json();
          if (!res.ok || !Array.isArray(data.expenses))
            throw new Error("SplitSmart lookup failed");
          existingSs = data.expenses;
        }

        const currencies = [
          ...new Set([
            ...rows.map((r) => r.currency),
            ...existingToshl.map((e) => e.currency.code),
            ...existingSs.map((e) => e.currency_code),
          ]),
        ];
        setRatesStatus("loading");
        const ratesToUSD = await fetchRatesToUSD(currencies);
        if (signal.aborted) return;
        setRatesLoaded(ratesToUSD);
        setRatesStatus(
          currencies.every((code) => ratesToUSD.has(code.toUpperCase()))
            ? "loaded"
            : "error",
        );

        const toshlMatches = new Map<string, ToshlExpense[]>();
        for (const row of rows) {
          const dups = findDuplicates(
            toBulkRow(row),
            existingToshl,
            ratesToUSD,
          );
          if (dups.length > 0) toshlMatches.set(row._id, dups);
        }

        const ssMatches = new Map<string, SplitSmartExpense[]>();
        for (const row of ssRows) {
          const rowDate = new Date(row.date).getTime();
          const dups = existingSs.filter((exp) => {
            const expDate = new Date(exp.date).getTime();
            const daysDiff = Math.abs(rowDate - expDate) / DAY_MS;
            if (daysDiff > 2) return false;
            const expCost = fromMinorNumber(
              exp.cost_minor,
              decimalsFor(exp.currency_code, currencyDecimals),
            );
            return amountsMatch(
              row.amount,
              row.currency,
              expCost,
              exp.currency_code,
              ratesToUSD,
            );
          });
          if (dups.length > 0) ssMatches.set(row._id, dups);
        }

        dispatch({
          type: "SET_DUPLICATE_MATCHES",
          toshl: toshlMatches,
          ss: ssMatches,
        });
        dispatch({ type: "SELECT_ALL_DUPLICATES" });
        dispatch({ type: "SET_DUPLICATE_CHECK_COMPLETE" });
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted)
          dispatch({ type: "SET_DUPLICATE_CHECK_LOADING", loading: false });
      }
    },
    [rows, dispatch, currencyDecimals],
  );

  useEffect(() => {
    if (duplicateCheckComplete) return;
    const controller = new AbortController();
    void runDuplicateCheck(controller.signal);
    return () => controller.abort();
  }, [duplicateCheckComplete, runDuplicateCheck]);

  if (failed) {
    return (
      <Alert
        severity="error"
        action={
          <Button onClick={() => dispatch({ type: "SET_STEP", step: 1 })}>
            Back
          </Button>
        }
      >
        Could not check for duplicates. Go back and try again.
      </Alert>
    );
  }

  const allChecked =
    rows.length > 0 && duplicateCheckedIds.size === rows.length;

  if (rows.length === 0) {
    return (
      <Stack spacing={2}>
        <Alert severity="info">
          No rows included. Go back and include the rows you want to add.
        </Alert>
        <Button onClick={() => dispatch({ type: "SET_STEP", step: 1 })}>
          Back
        </Button>
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      {isLoadingDuplicates && (
        <Alert severity="info" icon={<CircularProgress size={20} />}>
          <Typography variant="body2">Checking for duplicates…</Typography>
        </Alert>
      )}

      {!isLoadingDuplicates && duplicateCheckComplete && (
        <Alert severity="info">
          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
            <Typography variant="body2">
              Expenses within 10% amount and 2 days are flagged in Toshl (all
              rows) and SplitSmart (shared rows). Review any warnings before
              continuing.
            </Typography>
            <Button
              size="small"
              variant="text"
              onClick={() => setRatesModalOpen(true)}>
              Exchange rate details
            </Button>
          </Stack>
        </Alert>
      )}

      <TableContainer>
        <Table sx={expenseTableSx} size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
                  disabled={!duplicateCheckComplete}
                  inputProps={{ "aria-label": "Select all expenses" }}
                  checked={allChecked}
                  indeterminate={duplicateCheckedIds.size > 0 && !allChecked}
                  onChange={() =>
                    dispatch({
                      type: allChecked
                        ? "DESELECT_ALL_DUPLICATES"
                        : "SELECT_ALL_DUPLICATES",
                    })
                  }
                />
              </TableCell>
              <TableCell>Date</TableCell>
              <TableCell>Description</TableCell>
              <TableCell align="right">Amount</TableCell>
              <TableCell>Destination</TableCell>
              <TableCell>Toshl dup</TableCell>
              <TableCell>SplitSmart dup</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => {
              const toshlMatches = toshlDuplicateMatches.get(row._id) ?? [];
              const ssMatches = ssDuplicateMatches.get(row._id) ?? [];
              return (
                <TableRow key={row._id} hover>
                  <TableCell padding="checkbox">
                    <Checkbox
                      disabled={!duplicateCheckComplete}
                      inputProps={{ "aria-label": `Include ${row.description}` }}
                      checked={duplicateCheckedIds.has(row._id)}
                      onChange={() =>
                        dispatch({
                          type: "TOGGLE_DUPLICATE_CHECKED",
                          id: row._id,
                        })
                      }
                    />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{row.date}</TableCell>
                  <TableCell>{row.description}</TableCell>
                  <TableCell data-label="Amount" align="right">
                    {formatAmount(row.amount, row.currency, currencyDecimals)}{" "}
                    {row.currency}
                  </TableCell>
                  <TableCell data-label="Destination">
                    {row.splitsmartEnabled ? "Toshl + SplitSmart" : "Toshl"}
                  </TableCell>
                  <TableCell data-label="Toshl dup">
                    {toshlMatches.length > 0 ? (
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <IconButton
                          size="small"
                          color="warning"
                          onClick={() => setToshlModalRow(row)}
                          aria-label={`${formatNumber(toshlMatches.length)} possible Toshl duplicate(s)`}>
                          <WarningAmberIcon />
                        </IconButton>
                        <Typography variant="caption" color="text.secondary">
                          {formatNumber(toshlMatches.length)}
                        </Typography>
                      </Stack>
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        —
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell data-label="SplitSmart dup">
                    {!row.splitsmartEnabled ? (
                      <Typography variant="body2" color="text.disabled">
                        n/a
                      </Typography>
                    ) : ssMatches.length > 0 ? (
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <IconButton
                          size="small"
                          color="warning"
                          onClick={() => setSsModalRow(row)}
                          aria-label={`${formatNumber(ssMatches.length)} possible SplitSmart duplicate(s)`}>
                          <WarningAmberIcon />
                        </IconButton>
                        <Typography variant="caption" color="text.secondary">
                          {formatNumber(ssMatches.length)}
                        </Typography>
                      </Stack>
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        —
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      <Stack direction="row" spacing={2}>
        <Button onClick={() => dispatch({ type: "SET_STEP", step: 1 })}>
          Back
        </Button>
        <Button
          variant="contained"
          disabled={!duplicateCheckComplete || !duplicateCheckedIds.size}
          onClick={() => dispatch({ type: "SET_STEP", step: 3 })}>
          Continue
        </Button>
      </Stack>

      <DuplicateDetailsModal
        open={toshlModalRow !== null}
        onClose={() => setToshlModalRow(null)}
        row={toshlModalRow ? toBulkRow(toshlModalRow) : null}
        matches={
          toshlModalRow
            ? (toshlDuplicateMatches.get(toshlModalRow._id) ?? [])
            : []
        }
        categories={categories}
        allTags={allTags}
        ratesToUSD={ratesLoaded}
      />
      <SsDuplicateDetailsModal
        open={ssModalRow !== null}
        onClose={() => setSsModalRow(null)}
        row={ssModalRow ? toSsRow(ssModalRow) : null}
        matches={
          ssModalRow ? (ssDuplicateMatches.get(ssModalRow._id) ?? []) : []
        }
      />
      <ExchangeRatesModal
        open={ratesModalOpen}
        onClose={() => setRatesModalOpen(false)}
        rates={ratesLoaded}
        ratesStatus={ratesStatus}
      />
    </Stack>
  );
}
