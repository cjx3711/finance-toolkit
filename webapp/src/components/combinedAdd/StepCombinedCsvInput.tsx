import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import { CombinedRow, parseCsvToCombinedRows } from "./combinedAddTypes";
import type { CombinedAddAction } from "./combinedAddReducer";

type ImportMode = "add" | "replace" | "new";
interface StepCombinedCsvInputProps {
  existingRowCount: number;
  onImport: (rows: CombinedRow[], mode: ImportMode) => void;
  csvText: string;
  parseErrors: string[];
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

export function StepCombinedCsvInput({
  existingRowCount,
  onImport,
  csvText,
  parseErrors,
  categories,
  allTags,
  ssCategories,
  dispatch,
}: StepCombinedCsvInputProps) {
  const [mode, setMode] = useState<ImportMode>("add");
  const close = () => dispatch({ type: "SET_STEP", step: 1 });
  const handleParse = () => {
    const { rows, errors } = parseCsvToCombinedRows(
      csvText,
      categories,
      allTags,
      ssCategories,
    );
    if (errors.length) dispatch({ type: "PARSE_CSV", rows: [], errors });
    else onImport(rows, mode);
  };
  return (
    <Dialog open onClose={close} maxWidth="md" fullWidth>
      <DialogTitle>Import CSV</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {existingRowCount > 0 && (
            <TextField
              select
              label="Destination"
              size="small"
              value={mode}
              onChange={(e) => setMode(e.target.value as ImportMode)}
              helperText={
                mode === "replace"
                  ? "Your previous draft will be kept as a backup."
                  : undefined
              }
            >
              <MenuItem value="add">Append to this draft</MenuItem>
              <MenuItem value="new">Start a new draft</MenuItem>
              <MenuItem value="replace">Replace this draft</MenuItem>
            </TextField>
          )}
          <Typography variant="body2" color="text.secondary">
            Paste expenses with a header row. You can edit categories and splits
            after importing.
          </Typography>
          <TextField
            autoFocus
            label="CSV content"
            multiline
            minRows={7}
            maxRows={16}
            fullWidth
            value={csvText}
            onChange={(e) =>
              dispatch({ type: "SET_CSV_TEXT", text: e.target.value })
            }
            placeholder={
              "date,description,amount,currency,category,tags,ss_category\n2026-01-15,Dinner,42.50,SGD,food_drinks,eating_out,dining_out"
            }
            sx={{
              "& textarea": { fontFamily: "monospace", fontSize: "0.875rem" },
            }}
          />
          {parseErrors.map((err, i) => (
            <Alert severity="error" key={i}>
              {err}
            </Alert>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        <Button
          sx={{ mr: "auto" }}
          onClick={() => dispatch({ type: "TOGGLE_PROMPT_MODAL" })}
        >
          Show LLM prompt
        </Button>
        <Button onClick={close}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!csvText.trim()}
          onClick={handleParse}
        >
          {mode === "add" && existingRowCount ? "Append CSV" : "Import CSV"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
