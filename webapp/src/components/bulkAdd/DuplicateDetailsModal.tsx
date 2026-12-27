import {
  Button,
  Dialog,
  DialogActions,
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
import { expenseTableSx } from "../expenseTable";
import { BulkExpenseRow } from "./bulkAddTypes";
import { ToshlCategory, ToshlExpense, ToshlTag } from "../../hooks/useAccounts";
import { convertToUSD } from "./currencyUtils";
import { formatNumber } from "../../formatNumber";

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
      return formatNumber(abs, 2);
    }
    const usd = convertToUSD(amount, currencyCode, ratesToUSD);
    return usd === null ? formatNumber(abs, 2) : `${formatNumber(abs, 2)} (≈ ${formatNumber(usd, 2)} USD)`;
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Possible duplicates</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="subtitle2">New expense (from CSV)</Typography>
          <Table size="small" sx={expenseTableSx}>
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
                <TableCell data-label="Amount" align="right">{formatAmount(row.amount, row.currency)}</TableCell>
                <TableCell data-label="Currency">{row.currency}</TableCell>
                <TableCell data-label="Category">{row.categoryDisplay}</TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <Typography variant="subtitle2">Existing expenses in Toshl</Typography>
          <Table size="small" sx={expenseTableSx}>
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
                  <TableCell data-label="Amount" align="right">
                    {formatAmount(exp.amount, exp.currency.code)}
                  </TableCell>
                  <TableCell data-label="Currency">{exp.currency.code}</TableCell>
                  <TableCell data-label="Category">{categoryName(exp.category)}</TableCell>
                  <TableCell data-label="Tags">{exp.tags?.length ? tagNames(exp.tags) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
