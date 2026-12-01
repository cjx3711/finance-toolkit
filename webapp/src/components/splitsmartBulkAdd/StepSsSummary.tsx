import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useCallback, useMemo, useState } from "react";
import { SsBulkAddAction } from "../../SplitSmartBulkAdd";
import {
  SsBulkExpenseRow,
  computeSplitShares,
  toExpenseBody,
} from "./splitsmartBulkAddTypes";
import { useUserAccounts } from "../../hooks/useAccounts";
import { decimalsFor } from "../../currencyMinor";
import { formatNumber } from "../../formatNumber";

function ssRowsToCsv(rows: SsBulkExpenseRow[]): string {
  const header = "date,description,amount,currency,category";
  const lines = rows.map((r) =>
    `${r.date},${r.description},${r.amount},${r.currency},${r.categoryDisplay}`
  );
  return [header, ...lines].join("\n");
}

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface StepSsSummaryProps {
  rows: SsBulkExpenseRow[];
  selectedIds: Set<string>;
  duplicateCheckedIds: Set<string>;
  dispatch: React.Dispatch<SsBulkAddAction>;
}

export function StepSsSummary({
  rows,
  selectedIds,
  duplicateCheckedIds,
  dispatch,
}: StepSsSummaryProps) {
  const { userAccounts, currencyDecimals } = useUserAccounts();
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [submitResult, setSubmitResult] = useState<{
    success: number;
    failed: number;
  } | null>(null);

  const rowsToSubmit = useMemo(() => {
    return rows.filter(
      (r) =>
        selectedIds.has(r._id) &&
        duplicateCheckedIds.has(r._id) &&
        r.categoryId !== null &&
        r.friendId !== null
    );
  }, [rows, selectedIds, duplicateCheckedIds]);

  const summaryByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rowsToSubmit) {
      map.set(r.currency, (map.get(r.currency) ?? 0) + r.amount);
    }
    return map;
  }, [rowsToSubmit]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rowsToSubmit) {
      const cat = r.categoryDisplay || "Unknown";
      map.set(cat, (map.get(cat) ?? 0) + 1);
    }
    return map;
  }, [rowsToSubmit]);

  const handleSubmit = async () => {
    if (rowsToSubmit.length === 0 || submitting) return;

    const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");
    if (!splitsmartAPIKey) {
      alert("SplitSmart API key not found.");
      return;
    }

    const myId = userAccounts.splitsmart.id;
    if (!myId) {
      alert("Could not determine your SplitSmart user ID.");
      return;
    }

    setSubmitting(true);
    setProgress({ current: 0, total: rowsToSubmit.length });
    setSubmitResult(null);

    let success = 0;
    let failed = 0;

    for (let i = 0; i < rowsToSubmit.length; i++) {
      const row = rowsToSubmit[i];
      if (!row.friendId) {
        failed++;
        console.error("Row has no friend selected:", row._id);
        setProgress({ current: i + 1, total: rowsToSubmit.length });
        continue;
      }
      const decimals = decimalsFor(row.currency, currencyDecimals);
      const shares = computeSplitShares(row, decimals);
      const body = toExpenseBody(row, shares, myId);

      try {
        // A one-on-one expense: group_id stays null and SplitSmart checks that
        // the participants are exactly the two of us.
        const res = await fetch(`/api/splitsmart/friends/${row.friendId}/expenses`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${splitsmartAPIKey}`,
          },
          body: JSON.stringify(body),
        });
        if (res.ok) {
          success++;
        } else {
          failed++;
          const errText = await res.text();
          console.error(`Failed to create expense: ${errText}`);
        }
      } catch (err) {
        console.error("Request error:", err);
        failed++;
      }
      setProgress({ current: i + 1, total: rowsToSubmit.length });
    }

    setSubmitResult({ success, failed });
    setSubmitting(false);
  };

  const unprocessedRows = useMemo(() => {
    const submittedIds = new Set(rowsToSubmit.map((r) => r._id));
    return rows.filter((r) => !submittedIds.has(r._id));
  }, [rows, rowsToSubmit]);

  const handleDownloadUnprocessed = useCallback(() => {
    if (unprocessedRows.length === 0) return;
    const csv = ssRowsToCsv(unprocessedRows);
    downloadCsv(csv, "unprocessed_splitsmart_expenses.csv");
  }, [unprocessedRows]);

  const progressPercent =
    progress.total > 0 ? (progress.current / progress.total) * 100 : 0;

  return (
    <Stack spacing={2}>
      <Typography variant="body1">
        {formatNumber(rowsToSubmit.length)} expense(s) ready to add to SplitSmart.
      </Typography>

      {summaryByCurrency.size > 0 && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Total by currency
          </Typography>
          <Stack direction="row" spacing={2} flexWrap="wrap">
            {Array.from(summaryByCurrency.entries()).map(([curr, amt]) => (
              <Typography key={curr} variant="body2">
                {curr}: {formatNumber(amt, 2)}
              </Typography>
            ))}
          </Stack>
        </Box>
      )}

      {categoryBreakdown.size > 0 && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            By category
          </Typography>
          <Stack direction="row" spacing={2} flexWrap="wrap">
            {Array.from(categoryBreakdown.entries()).map(([cat, count]) => (
              <Typography key={cat} variant="body2">
                {cat}: {formatNumber(count)}
              </Typography>
            ))}
          </Stack>
        </Box>
      )}

      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Date</TableCell>
              <TableCell>Description</TableCell>
              <TableCell align="right">Amount</TableCell>
              <TableCell>Currency</TableCell>
              <TableCell>Category</TableCell>
              <TableCell>Friend</TableCell>
              <TableCell>Split</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rowsToSubmit.map((row) => (
              <TableRow key={row._id}>
                <TableCell>{row.date}</TableCell>
                <TableCell>{row.description}</TableCell>
                <TableCell align="right">{formatNumber(row.amount, 2)}</TableCell>
                <TableCell>{row.currency}</TableCell>
                <TableCell>{row.categoryDisplay}</TableCell>
                <TableCell>{row.friendDisplay}</TableCell>
                <TableCell>
                  {row.splitType === "i_paid_50_50" && "I paid, 50:50"}
                  {row.splitType === "they_paid_50_50" && "They paid, 50:50"}
                  {row.splitType === "they_owe_me_all" && "They owe all"}
                  {row.splitType === "i_owe_them_all" && "I owe all"}
                  {row.splitType === "custom" &&
                    `Custom (${formatNumber(row.myShares)}:${formatNumber(row.theirShares)}, ${row.customPayer === "me" ? "I" : "They"} paid)`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {submitting && (
        <Box>
          <Typography variant="body2" gutterBottom>
            {formatNumber(progress.current)} of {formatNumber(progress.total)} added
          </Typography>
          <LinearProgress variant="determinate" value={progressPercent} />
        </Box>
      )}

      {submitResult && !submitting && (
        <Alert severity={submitResult.failed > 0 ? "warning" : "success"}>
          {formatNumber(submitResult.success)} added successfully
          {submitResult.failed > 0 && `, ${formatNumber(submitResult.failed)} failed`}
        </Alert>
      )}

      {submitResult && unprocessedRows.length > 0 && (
        <Alert severity="info">
          {formatNumber(unprocessedRows.length)} expense(s) were not processed (unselected or
          failed duplicate check).
        </Alert>
      )}

      {!submitResult && !submitting && rowsToSubmit.length === 0 && (
        <Alert severity="warning">
          No expenses ready to submit.
          {rows.filter((r) => selectedIds.has(r._id) && r.categoryId !== null && r.friendId !== null && !duplicateCheckedIds.has(r._id)).length > 0 &&
            " Some selected expenses were not confirmed in the duplicate check step."}
          {rows.filter((r) => selectedIds.has(r._id) && (r.categoryId === null || r.friendId === null)).length > 0 &&
            " Some selected expenses are missing a category or friend."}
        </Alert>
      )}

      <Stack direction="row" spacing={2}>
        {!submitResult && (
          <>
            <Button
              onClick={() => dispatch({ type: "SS_SET_STEP", step: 2 })}
              disabled={submitting}>
              Back
            </Button>
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={submitting || rowsToSubmit.length === 0}>
              {submitting ? "Submitting…" : "Submit all"}
            </Button>
          </>
        )}
        {submitResult && (
          <>
            <Button
              variant="contained"
              onClick={() => dispatch({ type: "SS_SET_STEP", step: 0 })}>
              Done
            </Button>
            {unprocessedRows.length > 0 && (
              <Button variant="outlined" onClick={handleDownloadUnprocessed}>
                Download unprocessed CSV ({formatNumber(unprocessedRows.length)})
              </Button>
            )}
          </>
        )}
      </Stack>
    </Stack>
  );
}
