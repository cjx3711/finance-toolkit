import {
  Alert,
  Box,
  Button,
  Chip,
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
import { CombinedAddAction } from "../../CombinedAdd";
import { CombinedRow } from "./combinedAddTypes";
import {
  computeSplitShares,
  formatCost,
} from "../splitwiseBulkAdd/splitwiseBulkAddTypes";
import { useUserAccounts } from "../../hooks/useAccounts";

function rowsToCsv(rows: CombinedRow[]): string {
  const header = "date,description,amount,currency,category,tags,sw_category";
  const lines = rows.map((r) => {
    const tags = r.tags.map((t) => t.display).join("|");
    return `${r.date},${r.description},${r.amount},${r.currency},${r.toshlCategoryDisplay},${tags},${r.swCategoryDisplay}`;
  });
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

interface StepCombinedSummaryProps {
  rows: CombinedRow[];
  selectedIds: Set<string>;
  duplicateCheckedIds: Set<string>;
  dispatch: React.Dispatch<CombinedAddAction>;
}

type SubmitResult = {
  swCreated: number;
  toshlCreated: number;
  failed: number;
};

export function StepCombinedSummary({
  rows,
  selectedIds,
  duplicateCheckedIds,
  dispatch,
}: StepCombinedSummaryProps) {
  const { userAccounts, selectedTag, bulkAddTag } = useUserAccounts();
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [submitResult, setSubmitResult] = useState<SubmitResult | null>(null);

  const rowsToSubmit = useMemo(() => {
    return rows.filter(
      (r) =>
        selectedIds.has(r._id) &&
        duplicateCheckedIds.has(r._id) &&
        r.toshlCategoryId !== null &&
        (!r.splitwiseEnabled ||
          (r.friendId !== null && r.swCategoryId !== null))
    );
  }, [rows, selectedIds, duplicateCheckedIds]);

  const splitwiseCount = useMemo(
    () => rowsToSubmit.filter((r) => r.splitwiseEnabled).length,
    [rowsToSubmit]
  );

  const summaryByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rowsToSubmit) {
      map.set(r.currency, (map.get(r.currency) ?? 0) + r.amount);
    }
    return map;
  }, [rowsToSubmit]);

  const missingSplitwiseTag = splitwiseCount > 0 && !selectedTag;
  const missingBulkTag =
    rowsToSubmit.some((r) => !r.splitwiseEnabled) && !bulkAddTag;

  const handleSubmit = async () => {
    if (rowsToSubmit.length === 0 || submitting) return;

    const toshlAPIKey = localStorage.getItem("toshlAPIKey");
    if (!toshlAPIKey) {
      alert("Toshl API key not found.");
      return;
    }
    const splitwiseAPIKey = localStorage.getItem("splitwiseAPIKey");
    const myId = userAccounts.splitwise.id;

    if (missingBulkTag) {
      alert("Please configure the Bulk Add tag in Settings.");
      return;
    }
    if (missingSplitwiseTag) {
      alert("Please configure the Splitwise tag in Settings.");
      return;
    }
    if (splitwiseCount > 0 && (!splitwiseAPIKey || !myId)) {
      alert("Splitwise account is not ready.");
      return;
    }

    setSubmitting(true);
    setProgress({ current: 0, total: rowsToSubmit.length });
    setSubmitResult(null);

    let swCreated = 0;
    let toshlCreated = 0;
    let failed = 0;

    const createToshlEntry = async (
      row: CombinedRow,
      amount: number,
      tagIds: string[],
      extra?: { expense_id: number; friends: string[] }
    ): Promise<boolean> => {
      const data = {
        amount: -Math.abs(amount),
        currency: { code: row.currency },
        date: row.date,
        desc: row.description,
        category: row.toshlCategoryId,
        tags: tagIds,
        ...(extra ? { extra } : {}),
      };
      try {
        const res = await fetch("/api/toshl/entries", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${toshlAPIKey}`,
          },
          body: JSON.stringify(data),
        });
        return res.ok;
      } catch {
        return false;
      }
    };

    for (let i = 0; i < rowsToSubmit.length; i++) {
      const row = rowsToSubmit[i];

      if (row.splitwiseEnabled) {
        // 1. Create the Splitwise expense first to obtain its id.
        const shares = computeSplitShares(row);
        const body = {
          cost: formatCost(row.amount),
          description: row.description,
          date: `${row.date}T00:00:00Z`,
          currency_code: row.currency,
          category_id: row.swCategoryId,
          users__0__user_id: myId,
          users__0__paid_share: shares.mePaidShare,
          users__0__owed_share: shares.meOwedShare,
          users__1__user_id: row.friendId,
          users__1__paid_share: shares.friendPaidShare,
          users__1__owed_share: shares.friendOwedShare,
        };

        let expenseId: number | null = null;
        try {
          const res = await fetch("/api/splitwise/v3.0/create_expense", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${splitwiseAPIKey}`,
            },
            body: JSON.stringify(body),
          });
          if (res.ok) {
            const data = await res.json();
            expenseId = data?.expenses?.[0]?.id ?? null;
          }
        } catch (err) {
          console.error("Splitwise create error:", err);
        }

        if (expenseId === null) {
          // Splitwise failed — skip the dependent Toshl entry.
          failed++;
          setProgress({ current: i + 1, total: rowsToSubmit.length });
          continue;
        }
        swCreated++;

        // 2. Create the Toshl entry for my share, linked to the Splitwise expense.
        const myShare = parseFloat(shares.meOwedShare);
        if (myShare >= 0.005) {
          const tagIds = [
            ...row.tags
              .map((t) => t.toshlId)
              .filter((id): id is string => id !== null),
            ...(selectedTag ? [selectedTag.id] : []),
          ];
          const ok = await createToshlEntry(row, myShare, tagIds, {
            expense_id: expenseId,
            friends: [row.friendDisplay],
          });
          if (ok) toshlCreated++;
          else failed++;
        }
        // If my share rounds to 0, the Splitwise expense alone is the record.
      } else {
        // Toshl-only row: full amount + Bulk Add tag.
        const tagIds = [
          ...row.tags
            .map((t) => t.toshlId)
            .filter((id): id is string => id !== null),
          ...(bulkAddTag ? [bulkAddTag.id] : []),
        ];
        const ok = await createToshlEntry(row, row.amount, tagIds);
        if (ok) toshlCreated++;
        else failed++;
      }

      setProgress({ current: i + 1, total: rowsToSubmit.length });
    }

    setSubmitResult({ swCreated, toshlCreated, failed });
    setSubmitting(false);
  };

  const unprocessedRows = useMemo(() => {
    const submittedIds = new Set(rowsToSubmit.map((r) => r._id));
    return rows.filter((r) => !submittedIds.has(r._id));
  }, [rows, rowsToSubmit]);

  const handleDownloadUnprocessed = useCallback(() => {
    if (unprocessedRows.length === 0) return;
    downloadCsv(rowsToCsv(unprocessedRows), "unprocessed_expenses.csv");
  }, [unprocessedRows]);

  const progressPercent =
    progress.total > 0 ? (progress.current / progress.total) * 100 : 0;

  return (
    <Stack spacing={2}>
      <Typography variant="body1">
        {rowsToSubmit.length} expense(s) ready — {splitwiseCount} also to
        Splitwise.
      </Typography>

      {summaryByCurrency.size > 0 && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Total by currency
          </Typography>
          <Stack direction="row" spacing={2} flexWrap="wrap">
            {Array.from(summaryByCurrency.entries()).map(([curr, amt]) => (
              <Typography key={curr} variant="body2">
                {curr}: {amt.toFixed(2)}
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
              <TableCell>Toshl category</TableCell>
              <TableCell>Destination</TableCell>
              <TableCell align="right">Your share</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rowsToSubmit.map((row) => {
              const shares = computeSplitShares(row);
              return (
                <TableRow key={row._id}>
                  <TableCell>{row.date}</TableCell>
                  <TableCell>{row.description}</TableCell>
                  <TableCell align="right">
                    {row.amount.toFixed(2)} {row.currency}
                  </TableCell>
                  <TableCell>{row.toshlCategoryDisplay}</TableCell>
                  <TableCell>
                    {row.splitwiseEnabled ? (
                      <Chip
                        size="small"
                        color="primary"
                        label={`Splitwise · ${row.friendDisplay}`}
                      />
                    ) : (
                      <Chip size="small" label="Toshl only" />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {row.splitwiseEnabled
                      ? `${shares.meOwedShare} ${row.currency}`
                      : `${row.amount.toFixed(2)} ${row.currency}`}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      {submitting && (
        <Box>
          <Typography variant="body2" gutterBottom>
            {progress.current} of {progress.total} processed
          </Typography>
          <LinearProgress variant="determinate" value={progressPercent} />
        </Box>
      )}

      {submitResult && !submitting && (
        <Alert severity={submitResult.failed > 0 ? "warning" : "success"}>
          {submitResult.swCreated} Splitwise expense(s) and{" "}
          {submitResult.toshlCreated} Toshl entry(ies) created
          {submitResult.failed > 0 && `, ${submitResult.failed} failed`}.
        </Alert>
      )}

      {submitResult && unprocessedRows.length > 0 && (
        <Alert severity="info">
          {unprocessedRows.length} expense(s) were not processed (unselected,
          incomplete, or failed the duplicate check).
        </Alert>
      )}

      {!submitResult && !submitting && rowsToSubmit.length === 0 && (
        <Alert severity="warning">No expenses ready to submit.</Alert>
      )}

      {!submitResult && !submitting && missingBulkTag && (
        <Alert severity="error">
          Please configure the Bulk Add tag in Settings before submitting.
        </Alert>
      )}
      {!submitResult && !submitting && missingSplitwiseTag && (
        <Alert severity="error">
          Please configure the Splitwise tag in Settings before submitting
          shared expenses.
        </Alert>
      )}

      <Stack direction="row" spacing={2}>
        {!submitResult && (
          <>
            <Button
              onClick={() => dispatch({ type: "SET_STEP", step: 2 })}
              disabled={submitting}>
              Back
            </Button>
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={
                submitting ||
                rowsToSubmit.length === 0 ||
                missingBulkTag ||
                missingSplitwiseTag
              }>
              {submitting ? "Submitting…" : "Submit all"}
            </Button>
          </>
        )}
        {submitResult && (
          <>
            <Button
              variant="contained"
              onClick={() => dispatch({ type: "SET_STEP", step: 0 })}>
              Done
            </Button>
            {unprocessedRows.length > 0 && (
              <Button variant="outlined" onClick={handleDownloadUnprocessed}>
                Download unprocessed CSV ({unprocessedRows.length})
              </Button>
            )}
          </>
        )}
      </Stack>
    </Stack>
  );
}
