import {
  Dialog,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { BulkExpenseRow } from "./bulkAddTypes";
import { ToshlCategory, ToshlExpense, ToshlTag } from "../../hooks/useAccounts";
import { convertToUSD } from "./currencyUtils";

interface DuplicateDetailsModalProps {
  open: boolean;
  onClose: () => void;
  row: BulkExpenseRow | null;
  matches: ToshlExpense[];
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ratesToUSD: Map<string, number> | null;
}

export function DuplicateDetailsModal({
  open,
  onClose,
  row,
  matches,
  categories,
  allTags,
  ratesToUSD,
}: DuplicateDetailsModalProps) {
  if (!row) return null;

  const categoryName = (id: string) =>
    categories.find((c) => c.id === id)?.name ?? id;
  const tagNames = (ids: string[]) =>
    ids.map((id) => allTags.find((t) => t.id === id)?.name ?? id).join(", ");

  const formatAmount = (amount: number, currencyCode: string) => {
    const abs = Math.abs(amount);
    if (!ratesToUSD || currencyCode.toUpperCase() === "USD") {
      return abs.toFixed(2);
    }
    const rate = ratesToUSD.get(currencyCode.toUpperCase()) ?? 1;
    const usd = convertToUSD(amount, currencyCode, rate);
    return `${abs.toFixed(2)} (≈ ${usd.toFixed(2)} USD)`;
  };

  const formatExpAmount = (exp: ToshlExpense) => {
    const abs = Math.abs(exp.amount);
    if (!ratesToUSD || exp.currency.code.toUpperCase() === "USD") {
      return abs.toFixed(2);
    }
    const rate =
      ratesToUSD.get(exp.currency.code.toUpperCase()) ??
      exp.currency.rate ??
      exp.currency.main_rate ??
      1;
    const usd = convertToUSD(exp.amount, exp.currency.code, rate);
    return `${abs.toFixed(2)} (≈ ${usd.toFixed(2)} USD)`;
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Possible duplicates</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="subtitle2">New expense (from CSV)</Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Date</TableCell>
                <TableCell>Description</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell>Currency</TableCell>
                <TableCell>Category</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell>{row.date}</TableCell>
                <TableCell>{row.description}</TableCell>
                <TableCell align="right">{formatAmount(row.amount, row.currency)}</TableCell>
                <TableCell>{row.currency}</TableCell>
                <TableCell>{row.categoryDisplay}</TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <Typography variant="subtitle2">Existing expenses in Toshl</Typography>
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
              {matches.map((exp) => (
                <TableRow key={exp.id}>
                  <TableCell>{exp.date}</TableCell>
                  <TableCell>{exp.desc}</TableCell>
                  <TableCell align="right">
                    {formatExpAmount(exp)}
                  </TableCell>
                  <TableCell>{exp.currency.code}</TableCell>
                  <TableCell>{categoryName(exp.category)}</TableCell>
                  <TableCell>{exp.tags?.length ? tagNames(exp.tags) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
