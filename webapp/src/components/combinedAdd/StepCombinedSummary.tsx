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
import { expenseTableSx } from "../expenseTable";
import { useCallback, useMemo, useState } from "react";
import {
  computeSplitShares,
  expensePath,
  toExpenseBody,
  validSplit,
} from "../splitsmartBulkAdd/split";
import type { CombinedAddAction } from "./combinedAddReducer";
import { CombinedAddState, CombinedRow } from "./combinedAddTypes";
import { useUserAccounts } from "../../hooks/useAccounts";
import {
  decimalsFor,
  formatMinorAmount,
  fromMinorNumber,
  formatAmount,
} from "../../currencyMinor";
import { formatNumber } from "../../formatNumber";

function rowsToCsv(rows: CombinedRow[]): string {
  const header = "date,description,amount,currency,category,tags,ss_category";
  const lines = rows.map((r) => {
    const tags = r.tags.map((t) => t.display).join("|");
    return `${r.date},${r.description},${r.amount},${r.currency},${r.toshlCategoryDisplay},${tags},${r.ssCategoryDisplay}`;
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
  dispatch: (action: CombinedAddAction) => boolean;
  submission: CombinedAddState["submission"];
  onSubmittingChange: (submitting: boolean) => void;
}

export function StepCombinedSummary({
  rows,
  selectedIds,
  duplicateCheckedIds,
  dispatch,
  submission,
  onSubmittingChange,
}: StepCombinedSummaryProps) {
  const { userAccounts, selectedTag, bulkAddTag, currencyDecimals } =
    useUserAccounts();
  const [submitting, setSubmitting] = useState(false);
  const progress = submission ?? { current: 0, total: 0 };
  const submitResult = submission?.status === "finished" ? submission : null;
  const interrupted = submission?.status === "running" && !submitting;

  const rowsToSubmit = useMemo(() => {
    return rows.filter(
      (r) =>
        selectedIds.has(r._id) &&
        duplicateCheckedIds.has(r._id) &&
        r.toshlCategoryId !== null &&
        (!r.splitsmartEnabled ||
          (validSplit(r) && r.ssCategoryId !== null)),
    );
  }, [rows, selectedIds, duplicateCheckedIds]);

  const splitsmartCount = useMemo(
    () => rowsToSubmit.filter((r) => r.splitsmartEnabled).length,
    [rowsToSubmit],
  );

  const summaryByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rowsToSubmit) {
      map.set(r.currency, (map.get(r.currency) ?? 0) + r.amount);
    }
    return map;
  }, [rowsToSubmit]);

  const missingSplitSmartTag = splitsmartCount > 0 && !selectedTag;
  const missingBulkTag =
    rowsToSubmit.some((r) => !r.splitsmartEnabled) && !bulkAddTag;

  const handleSubmit = async () => {
    if (rowsToSubmit.length === 0 || submitting || submission) return;

    const toshlAPIKey = localStorage.getItem("toshlAPIKey");
    if (!toshlAPIKey) {
      alert("Toshl API key not found.");
      return;
    }
    const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");
    const myId = userAccounts.splitsmart.id;

    if (missingBulkTag) {
      alert("Please configure the Bulk Add tag in Settings.");
      return;
    }
    if (missingSplitSmartTag) {
      alert("Please configure the SplitSmart tag in Settings.");
      return;
    }
    if (splitsmartCount > 0 && (!splitsmartAPIKey || !myId)) {
      alert("SplitSmart account is not ready.");
      return;
    }

    const saved = dispatch({
      type: "SET_SUBMISSION",
      submission: {
        status: "running",
        current: 0,
        total: rowsToSubmit.length,
        ssCreated: 0,
        toshlCreated: 0,
        failed: 0,
      },
    });
    if (!saved) {
      dispatch({ type: "SET_SUBMISSION", submission: null });
      return;
    }
    setSubmitting(true);
    onSubmittingChange(true);

    let ssCreated = 0;
    let toshlCreated = 0;
    let failed = 0;
    const saveProgress = (current: number) =>
      dispatch({
        type: "SET_SUBMISSION",
        submission: {
          status: "running",
          current,
          total: rowsToSubmit.length,
          ssCreated,
          toshlCreated,
          failed,
        },
      });

    const createToshlEntry = async (
      row: CombinedRow,
      amount: number,
      tagIds: string[],
      extra?: { expense_id: string; friends: string[] },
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

      if (row.splitsmartEnabled) {
        // 1. Create the SplitSmart expense first to obtain its id.
        const decimals = decimalsFor(row.currency, currencyDecimals);
        const shares = computeSplitShares(row, decimals);
        const body = toExpenseBody(
          { ...row, categoryId: row.ssCategoryId },
          shares,
          myId,
        );

        let expenseId: string | null = null;
        try {
          const res = await fetch(
            expensePath(shares),
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${splitsmartAPIKey}`,
              },
              body: JSON.stringify(body),
            },
          );
          if (res.ok) {
            // 201 { id }, a ULID.
            const data = await res.json();
            expenseId = data?.id ?? null;
          } else {
            console.error("SplitSmart create failed:", await res.text());
          }
        } catch (err) {
          console.error("SplitSmart create error:", err);
        }

        if (expenseId === null) {
          // SplitSmart failed — skip the dependent Toshl entry.
          failed++;
          saveProgress(i + 1);
          continue;
        }
        ssCreated++;
        saveProgress(i);

        // 2. Create the Toshl entry for my share, linked to the SplitSmart expense.
        // A share of zero minor units means I owe nothing, so there is nothing
        // to record personally - this replaces a hardcoded half-cent floor,
        // which had no meaning in a 0-decimal currency.
        const myShare = fromMinorNumber(shares.meOwedMinor, decimals);
        if (shares.meOwedMinor > 0) {
          const tagIds = [
            ...row.tags
              .map((t) => t.toshlId)
              .filter((id): id is string => id !== null),
            ...(selectedTag ? [selectedTag.id] : []),
          ];
          const ok = await createToshlEntry(row, myShare, tagIds, {
            expense_id: expenseId,
            friends: shares.friends.map((f) => f.label),
          });
          if (ok) toshlCreated++;
          else failed++;
        }
        // If my share rounds to 0, the SplitSmart expense alone is the record.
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

      saveProgress(i + 1);
    }

    dispatch({
      type: "SET_SUBMISSION",
      submission: {
        status: "finished",
        current: rowsToSubmit.length,
        total: rowsToSubmit.length,
        ssCreated,
        toshlCreated,
        failed,
      },
    });
    setSubmitting(false);
    onSubmittingChange(false);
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
      {interrupted && (
        <Alert severity="warning">
          This submission was interrupted. Saved progress: {formatNumber(progress.current)} of{" "}
          {formatNumber(progress.total)} rows processed. Some requests may have succeeded
          before the page closed. Check Toshl and SplitSmart before creating a
          new draft for any remaining expenses; this draft will not resend them.
        </Alert>
      )}
      {!submission && rowsToSubmit.length > 0 && (
        <Typography variant="body1">
          {formatNumber(rowsToSubmit.length)} {rowsToSubmit.length === 1 ? "expense" : "expenses"} ready · {formatNumber(splitsmartCount)} shared
        </Typography>
      )}

      {submitResult && !submitting && (
        <Alert severity={submitResult.failed > 0 ? "warning" : "success"}>
          {formatNumber(submitResult.ssCreated)} SplitSmart{" "}
          {submitResult.ssCreated === 1 ? "expense" : "expenses"} and{" "}
          {formatNumber(submitResult.toshlCreated)} Toshl{" "}
          {submitResult.toshlCreated === 1 ? "entry" : "entries"} created
          {submitResult.failed > 0 && `, ${formatNumber(submitResult.failed)} failed`}.
        </Alert>
      )}

      {summaryByCurrency.size > 0 && (
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Total by currency
          </Typography>
          <Stack direction="row" gap={2} flexWrap="wrap">
            {Array.from(summaryByCurrency.entries()).map(([curr, amt]) => (
              <Typography key={curr} variant="body2">
                {curr}: {formatAmount(amt, curr, currencyDecimals)}
              </Typography>
            ))}
          </Stack>
        </Box>
      )}

      <TableContainer>
        <Table sx={expenseTableSx} size="small">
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
              const decimals = decimalsFor(row.currency, currencyDecimals);
              const shares = computeSplitShares(row, decimals);
              return (
                <TableRow key={row._id}>
                  <TableCell>{row.date}</TableCell>
                  <TableCell>{row.description}</TableCell>
                  <TableCell data-label="Amount" align="right">
                    {formatMinorAmount(shares.costMinor, decimals)} {row.currency}
                  </TableCell>
                  <TableCell data-label="Toshl category">{row.toshlCategoryDisplay}</TableCell>
                  <TableCell>
                    {row.splitsmartEnabled ? (
                      <Stack spacing={0.5} alignItems="flex-start">
                        <Chip
                          size="small"
                          color="primary"
                          sx={{ height: "auto", "& .MuiChip-label": { whiteSpace: "normal" } }}
                          label={`SplitSmart · Paid by ${shares.friends.find((f) => f.paidMinor)?.label ?? "you"}`}
                        />
                        {shares.friends.map((f) => (
                          <span key={f.id}>
                            {f.label} · {formatMinorAmount(f.owedMinor, decimals)} {row.currency}
                          </span>
                        ))}
                      </Stack>
                    ) : (
                      <Chip size="small" label="Toshl only" />
                    )}
                  </TableCell>
                  <TableCell data-label="Your share" align="right">
                    {row.splitsmartEnabled
                      ? `${formatMinorAmount(shares.meOwedMinor, decimals)} ${row.currency}`
                      : `${formatMinorAmount(shares.costMinor, decimals)} ${row.currency}`}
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
            {formatNumber(progress.current)} of {formatNumber(progress.total)} processed
          </Typography>
          <LinearProgress variant="determinate" value={progressPercent} />
        </Box>
      )}

      {submitResult && unprocessedRows.length > 0 && (
        <Alert severity="info">
          {formatNumber(unprocessedRows.length)}{" "}
          {unprocessedRows.length === 1 ? "expense was" : "expenses were"} excluded from submission.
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
      {!submitResult && !submitting && missingSplitSmartTag && (
        <Alert severity="error">
          Please configure the SplitSmart tag in Settings before submitting
          shared expenses.
        </Alert>
      )}

      <Stack direction="row" gap={1.5} flexWrap="wrap">
        {!submission && (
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
                missingBulkTag ||
                missingSplitSmartTag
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
              onClick={() =>
                downloadCsv(rowsToCsv(rows), "submitted_draft.csv")
              }
            >
              Download CSV
            </Button>
            {unprocessedRows.length > 0 && (
              <Button variant="outlined" onClick={handleDownloadUnprocessed}>
                Download excluded CSV ({formatNumber(unprocessedRows.length)})
              </Button>
            )}
          </>
        )}
      </Stack>
    </Stack>
  );
}
