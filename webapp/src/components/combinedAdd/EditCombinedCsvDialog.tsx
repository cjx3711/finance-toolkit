import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from "@mui/material";
import type { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import type { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import { CombinedRow, parseCsvToCombinedRows } from "./combinedAddTypes";
import type { CombinedAddAction } from "./combinedAddReducer";

interface EditCombinedCsvDialogProps {
  value: string;
  rows: CombinedRow[];
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

export function EditCombinedCsvDialog({
  value,
  rows,
  categories,
  allTags,
  ssCategories,
  dispatch,
}: EditCombinedCsvDialogProps) {
  const [errors, setErrors] = useState<string[]>([]);
  const close = () => dispatch({ type: "SET_EDITOR_BUFFER", buffer: null });
  const save = () => {
    const parsed = parseCsvToCombinedRows(
      value,
      categories,
      allTags,
      ssCategories,
      rows,
    );
    setErrors(parsed.errors);
    if (parsed.errors.length === 0)
      dispatch({ type: "APPLY_CSV_EDIT", rows: parsed.rows });
  };
  return (
    <Dialog
      open
      onClose={close}
      maxWidth="lg"
      fullWidth
      aria-labelledby="edit-csv-title"
    >
      <DialogTitle id="edit-csv-title">Edit CSV</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="info">
            Edit any row, add new lines, or delete lines to remove expenses.
            Keep each existing row_id to retain its selection and SplitSmart
            settings; leave row_id blank for new rows. Saving sorts all rows by
            date, oldest first.
          </Alert>
          <TextField
            label="Edit CSV content"
            multiline
            minRows={12}
            maxRows={22}
            fullWidth
            value={value}
            onChange={(event) => {
              setErrors([]);
              dispatch({
                type: "SET_EDITOR_BUFFER",
                buffer: { kind: "csv", value: event.target.value },
              });
            }}
            inputProps={{ spellCheck: false }}
            sx={{
              "& textarea": { fontFamily: "monospace", fontSize: "0.875rem" },
            }}
          />
          {errors.map((error, index) => (
            <Alert severity="error" key={index}>
              {error}
            </Alert>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Cancel</Button>
        <Button variant="contained" onClick={save}>
          Save CSV
        </Button>
      </DialogActions>
    </Dialog>
  );
}
