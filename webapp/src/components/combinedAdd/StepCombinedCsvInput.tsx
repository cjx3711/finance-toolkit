import { Alert, Box, Button, Stack, TextField } from "@mui/material";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import { parseCsvToCombinedRows } from "./combinedAddTypes";
import { CombinedAddAction } from "../../CombinedAdd";

interface StepCombinedCsvInputProps {
  csvText: string;
  parseErrors: string[];
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

export function StepCombinedCsvInput({
  csvText,
  parseErrors,
  categories,
  allTags,
  ssCategories,
  dispatch,
}: StepCombinedCsvInputProps) {
  const handleParse = () => {
    const { rows, errors } = parseCsvToCombinedRows(
      csvText,
      categories,
      allTags,
      ssCategories
    );
    if (errors.length > 0) {
      dispatch({ type: "PARSE_CSV", rows: [], errors });
    } else {
      dispatch({ type: "PARSE_CSV", rows, errors: [] });
      dispatch({ type: "SET_STEP", step: 1 });
    }
  };

  return (
    <Stack spacing={2}>
      <Alert severity="info">
        Use an LLM to format your data into the expected CSV format. Every row
        is added to Toshl and carries a pre-filled SplitSmart category; in the
        next step you tick which rows are shared and set the friend and split.
      </Alert>

      <Button
        variant="outlined"
        onClick={() => dispatch({ type: "TOGGLE_PROMPT_MODAL" })}
        sx={{ alignSelf: "flex-start" }}>
        Show LLM Prompt
      </Button>

      <Box
        component="pre"
        sx={{
          bgcolor: "action.hover",
          borderRadius: 1,
          p: 2,
          fontSize: "0.85rem",
          overflowX: "auto",
        }}>
        {`date,description,amount,currency,category,tags,ss_category\n2024-01-15,Dinner at restaurant,42.50,SGD,food_drinks,eating_out,dining_out\n2024-01-16,Grab ride,12.00,SGD,transport,grab,transportation`}
      </Box>

      <TextField
        label="CSV content"
        multiline
        rows={12}
        fullWidth
        value={csvText}
        onChange={(e) => dispatch({ type: "SET_CSV_TEXT", text: e.target.value })}
        placeholder="date,description,amount,currency,category,tags,ss_category"
      />

      {parseErrors.map((err, i) => (
        <Alert severity="error" key={i}>
          {err}
        </Alert>
      ))}

      <Box>
        <Button variant="contained" onClick={handleParse}>
          Parse & Continue
        </Button>
      </Box>
    </Stack>
  );
}
