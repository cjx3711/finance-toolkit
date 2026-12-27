import {
  Autocomplete,
  Button,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo } from "react";
import { BulkSplitControls } from "./SplitEditor";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import { SsBulkAddAction } from "../../SplitSmartBulkAdd";
import { SsCategory, SsBulkExpenseRow } from "./splitsmartBulkAddTypes";
import { formatNumber } from "../../formatNumber";

interface SsBulkActionToolbarProps {
  selectedCount: number;
  rows: SsBulkExpenseRow[];
  selectedIds: Set<string>;
  categories: SsCategory[];
  friends: SplitSmartFriend[];
  dispatch: React.Dispatch<SsBulkAddAction>;
}

function ssRowsToCsv(rows: SsBulkExpenseRow[]): string {
  const header = "date,description,amount,currency,category";
  const lines = rows.map((r) =>
    `${r.date},${r.description},${r.amount},${r.currency},${r.categoryDisplay}`
  );
  return [header, ...lines].join("\n");
}

export function SsBulkActionToolbar({
  selectedCount,
  rows,
  selectedIds,
  categories,
  friends,
  dispatch,
}: SsBulkActionToolbarProps) {
  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        id: c.id,
        label: c.parentName ? `${c.parentName} › ${c.name}` : c.name,
      })),
    [categories]
  );

  const friendOptions = useMemo(
    () =>
      friends.map((f) => ({
        id: f.id,
        label: friendName(f),
      })),
    [friends]
  );

  return (
    <Paper
      elevation={2}
      sx={{
        p: 2,
        display: "flex",
        alignItems: "center",
        gap: 2,
        flexWrap: "wrap",
      }}>
      <Typography
        variant="body2"
        sx={{ fontWeight: "bold", whiteSpace: "nowrap" }}>
        {formatNumber(selectedCount)} selected
      </Typography>

      <Autocomplete
        size="small"
        options={categoryOptions}
        getOptionLabel={(o) => o.label}
        sx={{ width: { xs: "100%", sm: 220 } }}
        disabled={selectedCount === 0}
        onChange={(_, value) => {
          if (value) {
            dispatch({
              type: "SS_BULK_SET_CATEGORY",
              categoryId: value.id,
              categoryDisplay: value.label,
            });
          }
        }}
        renderInput={(params) => (
          <TextField {...params} label="Set Category" />
        )}
      />

      <BulkSplitControls
        options={friendOptions}
        disabled={selectedCount === 0}
        dispatch={dispatch}
      />

      <Stack direction="row" flexWrap="wrap" gap={1} sx={{ ml: { sm: "auto" } }}>
        <Button
          size="small"
          variant="outlined"
          onClick={() => dispatch({ type: "SS_INVERT_SELECTION" })}
        >
          Invert selection
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => {
            const selected = rows.filter((r) => selectedIds.has(r._id));
            if (selected.length === 0) return;
            const csv = ssRowsToCsv(selected);
            navigator.clipboard.writeText(csv);
          }}
          disabled={selectedCount === 0}
        >
          Copy CSV
        </Button>
      </Stack>
    </Paper>
  );
}
