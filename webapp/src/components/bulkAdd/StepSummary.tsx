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
import { BulkAddAction } from "../../BulkAdd";
import { BulkExpenseRow } from "./bulkAddTypes";
import { useUserAccounts } from "../../hooks/useAccounts";
import { formatNumber } from "../../formatNumber";

function rowsToCsv(rows: BulkExpenseRow[]): string {
  const header = "date,description,amount,currency,category,tags";
  const lines = rows.map((r) => {
    const tags = r.tags.map((t) => t.display).join("|");
    return `${r.date},${r.description},${r.amount},${r.currency},${r.categoryDisplay},${tags}`;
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

interface StepSummaryProps {
  rows: BulkExpenseRow[];
  selectedIds: Set<string>;
  duplicateCheckedIds: Set<string>;
  dispatch: React.Dispatch<BulkAddAction>;
}

export function StepSummary({
  rows,
  selectedIds,
  duplicateCheckedIds,
  dispatch,
}: StepSummaryProps) {
  const { bulkAddTag } = useUserAccounts();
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
        r.categoryId !== null
    );
  }, [rows, selectedIds, duplicateCheckedIds]);

  const summaryByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rowsToSubmit) {
      const curr = r.currency;
      map.set(curr, (map.get(curr) ?? 0) + r.amount);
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
    if (!bulkAddTag) {
      alert("Please configure the Bulk Add tag in Settings.");
      return;
    }

    const toshlAPIKey = localStorage.getItem("toshlAPIKey");
    if (!toshlAPIKey) {
      alert("Toshl API key not found.");
      return;
    }

    setSubmitting(true);
    setProgress({ current: 0, total: rowsToSubmit.length });
    setSubmitResult(null);

    let success = 0;
    let failed = 0;

    for (let i = 0; i < rowsToSubmit.length; i++) {
      const row = rowsToSubmit[i];
      const tagIds = [
        ...row.tags.map((t) => t.toshlId).filter((id): id is string => id !== null),
        bulkAddTag.id,
      ];

      const data = {
        amount: -Math.abs(row.amount),
        currency: { code: row.currency },
        date: row.date,
        desc: row.description,
        category: row.categoryId,
        tags: tagIds,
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
        if (res.ok) {
          success++;
        } else {
          failed++;
        }
      } catch {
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
    const csv = rowsToCsv(unprocessedRows);
    downloadCsv(csv, "unprocessed_expenses.csv");
  }, [unprocessedRows]);

  const progressPercent =
    progress.total > 0 ? (progress.current / progress.total) * 100 : 0;

  return (
    <Stack spacing={2}>
      <Typography variant="body1">
        {formatNumber(rowsToSubmit.length)} expense(s) ready to add.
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
              <TableCell>Tags</TableCell>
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
                <TableCell>
                  {row.tags.length > 0 && (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap">
                      {row.tags.map((tag, idx) => (
                        <Chip key={idx} label={tag.display} size="small" />
                      ))}
                    </Stack>
                  )}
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
        <Alert
          severity={submitResult.failed > 0 ? "warning" : "success"}
        >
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
          {rows.filter((r) => selectedIds.has(r._id) && r.categoryId !== null && !duplicateCheckedIds.has(r._id)).length > 0 &&
            " Some selected expenses were not confirmed in the duplicate check step."}
          {rows.filter((r) => selectedIds.has(r._id) && r.categoryId === null).length > 0 &&
            " Some selected expenses are missing a category."}
        </Alert>
      )}

      {!submitResult && !submitting && !bulkAddTag && (
        <Alert severity="error">
          Please configure the Bulk Add tag in Settings before submitting.
        </Alert>
      )}

      <Stack direction="row" spacing={2}>
        {!submitResult && (
          <>
            <Button
              onClick={() => dispatch({ type: "SET_STEP", step: 2 })}
              disabled={submitting}
            >
              Back
            </Button>
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={
                submitting ||
                rowsToSubmit.length === 0 ||
                !bulkAddTag
              }
            >
              {submitting ? "Submitting…" : "Submit all"}
            </Button>
          </>
        )}
        {submitResult && (
          <>
            <Button
              variant="contained"
              onClick={() => dispatch({ type: "SET_STEP", step: 0 })}
            >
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
