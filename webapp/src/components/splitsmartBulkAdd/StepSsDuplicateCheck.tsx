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
import { splitFriends } from "./split";
import { SsBulkAddAction } from "../../SplitSmartBulkAdd";
import { SplitSmartExpense, SsBulkExpenseRow } from "./splitsmartBulkAddTypes";
import { amountsMatch, fetchRatesToUSD } from "../bulkAdd/currencyUtils";
import { decimalsFor, formatAmount, fromMinorNumber } from "../../currencyMinor";
import { useUserAccounts } from "../../hooks/useAccounts";
import { SsDuplicateDetailsModal } from "./SsDuplicateDetailsModal";
import { ExchangeRatesModal } from "../bulkAdd/ExchangeRatesModal";
import { formatNumber } from "../../formatNumber";

interface StepSsDuplicateCheckProps {
  rows: SsBulkExpenseRow[];
  duplicateCheckedIds: Set<string>;
  duplicateMatches: Map<string, SplitSmartExpense[]>;
  isLoadingDuplicates: boolean;
  duplicateCheckComplete: boolean;
  dispatch: React.Dispatch<SsBulkAddAction>;
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function StepSsDuplicateCheck({
  rows,
  duplicateCheckedIds,
  duplicateMatches,
  isLoadingDuplicates,
  duplicateCheckComplete,
  dispatch,
}: StepSsDuplicateCheckProps) {
  const { currencyDecimals } = useUserAccounts();
  const [ratesStatus, setRatesStatus] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");
  const [ratesLoaded, setRatesLoaded] = useState<Map<string, number> | null>(null);
  const [ratesModalOpen, setRatesModalOpen] = useState(false);
  const [detailsRow, setDetailsRow] = useState<SsBulkExpenseRow | null>(null);

  const runDuplicateCheck = useCallback(async () => {
    if (rows.length === 0) {
      dispatch({ type: "SS_SET_DUPLICATE_CHECK_LOADING", loading: false });
      dispatch({ type: "SS_SET_DUPLICATE_CHECK_COMPLETE" });
      return;
    }

    const dates = rows.map((r) => r.date).sort();
    const minDate = addDays(dates[0], -2);
    const maxDate = addDays(dates[dates.length - 1], 2);

    dispatch({ type: "SS_SET_DUPLICATE_CHECK_LOADING", loading: true });

    const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");
    if (!splitsmartAPIKey) {
      dispatch({ type: "SS_SET_DUPLICATE_CHECK_LOADING", loading: false });
      dispatch({ type: "SS_SET_DUPLICATE_CHECK_COMPLETE" });
      return;
    }

    try {
      const res = await fetch(
        // is_payment=0: a settle-up is not spending, so it can never be a
        // duplicate of a bill being added.
        `/api/splitsmart/expenses?dated_after=${minDate}&dated_before=${maxDate}&is_payment=0&limit=500`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${splitsmartAPIKey}`,
          },
        }
      );
      const data = await res.json();
      const existingExpenses: SplitSmartExpense[] = Array.isArray(data.expenses)
        ? data.expenses
        : [];

      const currencies = [
        ...new Set([
          ...rows.map((r) => r.currency),
          ...existingExpenses.map((e) => e.currency_code),
        ]),
      ];

      setRatesStatus("loading");
      const ratesToUSD = await fetchRatesToUSD(currencies);
      setRatesLoaded(ratesToUSD);
      setRatesStatus(currencies.every((code) => ratesToUSD.has(code.toUpperCase())) ? "loaded" : "error");

      const matches = new Map<string, SplitSmartExpense[]>();
      for (const row of rows) {
        const rowDate = new Date(row.date).getTime();

        const dups = existingExpenses.filter((exp) => {
          const expDate = new Date(exp.date).getTime();
          const daysDiff = Math.abs(rowDate - expDate) / DAY_MS;
          if (daysDiff > 2) return false;

          const expCost = fromMinorNumber(
            exp.cost_minor,
            decimalsFor(exp.currency_code, currencyDecimals)
          );
          return amountsMatch(row.amount, row.currency, expCost, exp.currency_code, ratesToUSD);
        });

        if (dups.length > 0) {
          matches.set(row._id, dups);
        }
      }

      dispatch({ type: "SS_SET_DUPLICATE_MATCHES", matches });
      dispatch({ type: "SS_SELECT_ALL_DUPLICATES" });
    } catch (err) {
      console.error("Duplicate check failed:", err);
    } finally {
      dispatch({ type: "SS_SET_DUPLICATE_CHECK_LOADING", loading: false });
      dispatch({ type: "SS_SET_DUPLICATE_CHECK_COMPLETE" });
    }
  }, [rows, dispatch, currencyDecimals]);

  useEffect(() => {
    if (rows.length > 0 && !duplicateCheckComplete && !isLoadingDuplicates) {
      runDuplicateCheck();
    }
  }, [rows.length, duplicateCheckComplete, isLoadingDuplicates, runDuplicateCheck]);

  const allChecked =
    rows.length > 0 && duplicateCheckedIds.size === rows.length;

  if (rows.length === 0) {
    return (
      <Stack spacing={2}>
        <Alert severity="info">
          No rows selected. Go back and select the rows you want to add.
        </Alert>
        <Button onClick={() => dispatch({ type: "SS_SET_STEP", step: 1 })}>
          Back
        </Button>
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      {isLoadingDuplicates && (
        <Alert severity="info" icon={<CircularProgress size={20} />}>
          <Typography variant="body2">
            Checking for duplicates in SplitSmart…
          </Typography>
        </Alert>
      )}

      {!isLoadingDuplicates && duplicateCheckComplete && (
        <Alert severity="info">
          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
            <Typography variant="body2">
              Expenses within 10% amount and 2 days are flagged as potential
              duplicates. Review any warnings before continuing.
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
                  inputProps={{ "aria-label": "Select all expenses" }}
                  checked={allChecked}
                  indeterminate={duplicateCheckedIds.size > 0 && !allChecked}
                  onChange={() =>
                    dispatch({
                      type: allChecked
                        ? "SS_DESELECT_ALL_DUPLICATES"
                        : "SS_SELECT_ALL_DUPLICATES",
                    })
                  }
                />
              </TableCell>
              <TableCell>Date</TableCell>
              <TableCell>Description</TableCell>
              <TableCell align="right">Amount</TableCell>
              <TableCell>Category</TableCell>
              <TableCell>Friends</TableCell>
              <TableCell>Duplicates</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => {
              const matches = duplicateMatches.get(row._id) ?? [];
              const hasDuplicates = matches.length > 0;
              return (
                <TableRow key={row._id} hover>
                  <TableCell padding="checkbox">
                    <Checkbox
                      inputProps={{ "aria-label": `Include ${row.description}` }}
                      checked={duplicateCheckedIds.has(row._id)}
                      onChange={() =>
                        dispatch({
                          type: "SS_TOGGLE_DUPLICATE_CHECKED",
                          id: row._id,
                        })
                      }
                    />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                    {row.date}
                  </TableCell>
                  <TableCell>{row.description}</TableCell>
                  <TableCell data-label="Amount" align="right">
                    {formatAmount(row.amount, row.currency, currencyDecimals)} {row.currency}
                  </TableCell>
                  <TableCell data-label="Category">{row.categoryDisplay || "—"}</TableCell>
                  <TableCell data-label="Friends">{splitFriends(row).map((f) => f.label).join(", ") || "—"}</TableCell>
                  <TableCell data-label="Duplicates">
                    {hasDuplicates ? (
                      <Stack
                        direction="row"
                        alignItems="center"
                        spacing={0.5}>
                        <IconButton
                          size="small"
                          color="warning"
                          onClick={() => setDetailsRow(row)}
                          aria-label={`${formatNumber(matches.length)} possible duplicate(s)`}>
                          <WarningAmberIcon />
                        </IconButton>
                        <Typography variant="caption" color="text.secondary">
                          {formatNumber(matches.length)} possible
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
        <Button onClick={() => dispatch({ type: "SS_SET_STEP", step: 1 })}>
          Back
        </Button>
        <Button
          variant="contained"
          onClick={() => dispatch({ type: "SS_SET_STEP", step: 3 })}>
          Continue
        </Button>
      </Stack>

      <SsDuplicateDetailsModal
        open={detailsRow !== null}
        onClose={() => setDetailsRow(null)}
        row={detailsRow}
        matches={detailsRow ? (duplicateMatches.get(detailsRow._id) ?? []) : []}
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
