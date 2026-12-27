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
import { SplitSmartExpense, SsBulkExpenseRow } from "./splitsmartBulkAddTypes";
import { decimalsFor, formatAmount, formatMinorAmount } from "../../currencyMinor";
import { useUserAccounts } from "../../hooks/useAccounts";

interface SsDuplicateDetailsModalProps {
  open: boolean;
  onClose: () => void;
  row: SsBulkExpenseRow | null;
  matches: SplitSmartExpense[];
}

export function SsDuplicateDetailsModal({
  open,
  onClose,
  row,
  matches,
}: SsDuplicateDetailsModalProps) {
  const { currencyDecimals } = useUserAccounts();
  if (!row) return null;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Possible duplicates</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="subtitle2">New expense (from CSV)</Typography>
          <Table sx={expenseTableSx} size="small">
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
                <TableCell data-label="Amount" align="right">{formatAmount(row.amount, row.currency, currencyDecimals)}</TableCell>
                <TableCell data-label="Currency">{row.currency}</TableCell>
                <TableCell data-label="Category">{row.categoryDisplay || "—"}</TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <Typography variant="subtitle2">
            Existing expenses in SplitSmart
          </Typography>
          <Table sx={expenseTableSx} size="small">
            <TableHead>
              <TableRow>
                <TableCell>Date</TableCell>
                <TableCell>Description</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell>Currency</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {matches.map((exp) => (
                <TableRow key={exp.id}>
                  <TableCell>{exp.date.slice(0, 10)}</TableCell>
                  <TableCell>{exp.description}</TableCell>
                  <TableCell data-label="Amount" align="right">
                    {formatMinorAmount(
                      exp.cost_minor,
                      decimalsFor(exp.currency_code, currencyDecimals)
                    )}
                  </TableCell>
                  <TableCell data-label="Currency">{exp.currency_code}</TableCell>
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
