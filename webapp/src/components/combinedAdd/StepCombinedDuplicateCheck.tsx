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
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { useCallback, useEffect, useState } from "react";
import { ToshlCategory, ToshlExpense, ToshlTag } from "../../hooks/useAccounts";
import { CombinedAddAction } from "../../CombinedAdd";
import { CombinedRow } from "./combinedAddTypes";
import {
  SplitwiseExpense,
  SwBulkExpenseRow,
} from "../splitwiseBulkAdd/splitwiseBulkAddTypes";
import { BulkExpenseRow } from "../bulkAdd/bulkAddTypes";
import { fetchRatesToUSD, findDuplicates } from "../bulkAdd/currencyUtils";
import { DuplicateDetailsModal } from "../bulkAdd/DuplicateDetailsModal";
import { SwDuplicateDetailsModal } from "../splitwiseBulkAdd/SwDuplicateDetailsModal";
import { ExchangeRatesModal } from "../bulkAdd/ExchangeRatesModal";

interface StepCombinedDuplicateCheckProps {
  rows: CombinedRow[];
  duplicateCheckedIds: Set<string>;
  toshlDuplicateMatches: Map<string, ToshlExpense[]>;
  swDuplicateMatches: Map<string, SplitwiseExpense[]>;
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

// Adapters so we can reuse the Toshl/Splitwise duplicate utilities and modals.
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

function toSwRow(r: CombinedRow): SwBulkExpenseRow {
  return {
    _id: r._id,
    date: r.date,
    description: r.description,
    amount: r.amount,
    currency: r.currency,
    categoryId: r.swCategoryId,
    categoryDisplay: r.swCategoryDisplay,
    friendId: r.friendId,
    friendDisplay: r.friendDisplay,
    splitType: r.splitType,
    customPayer: r.customPayer,
    myShares: r.myShares,
    theirShares: r.theirShares,
  };
}

export function StepCombinedDuplicateCheck({
  rows,
  duplicateCheckedIds,
  toshlDuplicateMatches,
  swDuplicateMatches,
  isLoadingDuplicates,
  duplicateCheckComplete,
  categories,
  allTags,
  dispatch,
}: StepCombinedDuplicateCheckProps) {
  const [toshlModalRow, setToshlModalRow] = useState<CombinedRow | null>(null);
  const [swModalRow, setSwModalRow] = useState<CombinedRow | null>(null);
  const [ratesModalOpen, setRatesModalOpen] = useState(false);
  const [ratesStatus, setRatesStatus] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");
  const [ratesLoaded, setRatesLoaded] = useState<Map<string, number> | null>(
    null
  );

  const runDuplicateCheck = useCallback(async () => {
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
    const splitwiseAPIKey = localStorage.getItem("splitwiseAPIKey");
    const swRows = rows.filter((r) => r.splitwiseEnabled);

    try {
      // --- Fetch existing Toshl entries (all rows) ---
      let existingToshl: ToshlExpense[] = [];
      if (toshlAPIKey) {
        const res = await fetch(
          `/api/toshl/entries?type=expense&from=${minDate}&to=${maxDate}&per_page=500`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${toshlAPIKey}`,
            },
          }
        );
        const data = await res.json();
        existingToshl = Array.isArray(data) ? data : [];
      }

      // --- Fetch existing Splitwise expenses (only if needed) ---
      let existingSw: SplitwiseExpense[] = [];
      if (splitwiseAPIKey && swRows.length > 0) {
        const res = await fetch(
          `/api/splitwise/v3.0/get_expenses?dated_after=${minDate}&dated_before=${maxDate}&limit=500`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${splitwiseAPIKey}`,
            },
          }
        );
        const data = await res.json();
        existingSw = Array.isArray(data.expenses) ? data.expenses : [];
      }

      const currencies = [
        ...new Set([
          ...rows.map((r) => r.currency),
          ...existingToshl.map((e) => e.currency.code),
          ...existingSw.map((e) => e.currency_code),
        ]),
      ];
      setRatesStatus("loading");
      let ratesToUSD: Map<string, number>;
      try {
        ratesToUSD = await fetchRatesToUSD(currencies);
        setRatesLoaded(ratesToUSD);
        setRatesStatus("loaded");
      } catch {
        setRatesStatus("error");
        ratesToUSD = new Map(currencies.map((c) => [c.toUpperCase(), 1]));
      }

      const toshlMatches = new Map<string, ToshlExpense[]>();
      for (const row of rows) {
        const dups = findDuplicates(toBulkRow(row), existingToshl, ratesToUSD);
        if (dups.length > 0) toshlMatches.set(row._id, dups);
      }

      const swMatches = new Map<string, SplitwiseExpense[]>();
      for (const row of swRows) {
        const rowDate = new Date(row.date).getTime();
        const rowRate = ratesToUSD.get(row.currency.toUpperCase()) ?? 1;
        const rowAmountUSD = row.amount * rowRate;
        const dups = existingSw.filter((exp) => {
          const expDate = new Date(exp.date).getTime();
          const daysDiff = Math.abs(rowDate - expDate) / DAY_MS;
          if (daysDiff > 2) return false;
          const expCost = parseFloat(exp.cost);
          const expRate = ratesToUSD.get(exp.currency_code.toUpperCase()) ?? 1;
          const expAmountUSD = expCost * expRate;
          const maxAmt = Math.max(rowAmountUSD, expAmountUSD, 0.01);
          return Math.abs(rowAmountUSD - expAmountUSD) / maxAmt <= 0.1;
        });
        if (dups.length > 0) swMatches.set(row._id, dups);
      }

      dispatch({
        type: "SET_DUPLICATE_MATCHES",
        toshl: toshlMatches,
        sw: swMatches,
      });
      dispatch({ type: "SELECT_ALL_DUPLICATES" });
    } catch (err) {
      console.error("Duplicate check failed:", err);
    } finally {
      dispatch({ type: "SET_DUPLICATE_CHECK_LOADING", loading: false });
      dispatch({ type: "SET_DUPLICATE_CHECK_COMPLETE" });
    }
  }, [rows, dispatch]);

  useEffect(() => {
    if (rows.length > 0 && !duplicateCheckComplete && !isLoadingDuplicates) {
      runDuplicateCheck();
    }
  }, [rows.length, duplicateCheckComplete, isLoadingDuplicates, runDuplicateCheck]);

  const allChecked = rows.length > 0 && duplicateCheckedIds.size === rows.length;

  if (rows.length === 0) {
    return (
      <Stack spacing={2}>
        <Alert severity="info">
          No rows selected. Go back and select the rows you want to add.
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
          <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
            <Typography variant="body2">
              Expenses within 10% amount and 2 days are flagged in Toshl (all
              rows) and Splitwise (shared rows). Review any warnings before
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
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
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
              <TableCell>Splitwise dup</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => {
              const toshlMatches = toshlDuplicateMatches.get(row._id) ?? [];
              const swMatches = swDuplicateMatches.get(row._id) ?? [];
              return (
                <TableRow key={row._id} hover>
                  <TableCell padding="checkbox">
                    <Checkbox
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
                  <TableCell align="right">
                    {row.amount.toFixed(2)} {row.currency}
                  </TableCell>
                  <TableCell>
                    {row.splitwiseEnabled ? "Toshl + Splitwise" : "Toshl"}
                  </TableCell>
                  <TableCell>
                    {toshlMatches.length > 0 ? (
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <IconButton
                          size="small"
                          color="warning"
                          onClick={() => setToshlModalRow(row)}
                          aria-label={`${toshlMatches.length} possible Toshl duplicate(s)`}>
                          <WarningAmberIcon />
                        </IconButton>
                        <Typography variant="caption" color="text.secondary">
                          {toshlMatches.length}
                        </Typography>
                      </Stack>
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        —
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    {!row.splitwiseEnabled ? (
                      <Typography variant="body2" color="text.disabled">
                        n/a
                      </Typography>
                    ) : swMatches.length > 0 ? (
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <IconButton
                          size="small"
                          color="warning"
                          onClick={() => setSwModalRow(row)}
                          aria-label={`${swMatches.length} possible Splitwise duplicate(s)`}>
                          <WarningAmberIcon />
                        </IconButton>
                        <Typography variant="caption" color="text.secondary">
                          {swMatches.length}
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
            ? toshlDuplicateMatches.get(toshlModalRow._id) ?? []
            : []
        }
        categories={categories}
        allTags={allTags}
        ratesToUSD={ratesLoaded}
      />
      <SwDuplicateDetailsModal
        open={swModalRow !== null}
        onClose={() => setSwModalRow(null)}
        row={swModalRow ? toSwRow(swModalRow) : null}
        matches={swModalRow ? swDuplicateMatches.get(swModalRow._id) ?? [] : []}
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
