import {
  Autocomplete,
  Button,
  Divider,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo } from "react";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { SplitwiseFriend } from "../../Friends";
import { SwCategory, SplitType } from "../splitwiseBulkAdd/splitwiseBulkAddTypes";
import { CombinedAddAction } from "../../CombinedAdd";
import { CombinedRow } from "./combinedAddTypes";

interface CombinedActionToolbarProps {
  selectedCount: number;
  rows: CombinedRow[];
  selectedIds: Set<string>;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  swCategories: SwCategory[];
  friends: SplitwiseFriend[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

const SPLIT_OPTIONS: { value: SplitType; label: string }[] = [
  { value: "i_paid_50_50", label: "I paid, 50:50 split" },
  { value: "they_paid_50_50", label: "They paid, 50:50 split" },
  { value: "they_owe_me_all", label: "Other party owes me everything" },
  { value: "i_owe_them_all", label: "I owe other party everything" },
];

function rowsToCsv(rows: CombinedRow[]): string {
  const header = "date,description,amount,currency,category,tags,sw_category";
  const lines = rows.map((r) => {
    const tags = r.tags.map((t) => t.display).join("|");
    return `${r.date},${r.description},${r.amount},${r.currency},${r.toshlCategoryDisplay},${tags},${r.swCategoryDisplay}`;
  });
  return [header, ...lines].join("\n");
}

export function CombinedActionToolbar({
  selectedCount,
  rows,
  selectedIds,
  categories,
  allTags,
  swCategories,
  friends,
  dispatch,
}: CombinedActionToolbarProps) {
  const categoryOptions = useMemo(
    () => categories.map((c) => ({ id: c.id, label: c.name })),
    [categories]
  );

  const tagOptions = useMemo(
    () => allTags.map((t) => ({ id: t.id, label: t.name })),
    [allTags]
  );

  const swCategoryOptions = useMemo(
    () =>
      swCategories.map((c) => ({
        id: c.id,
        label: c.parentName ? `${c.parentName} › ${c.name}` : c.name,
      })),
    [swCategories]
  );

  const friendOptions = useMemo(
    () =>
      friends.map((f) => ({
        id: Number(f.id),
        label: [f.first_name, f.last_name].filter(Boolean).join(" "),
      })),
    [friends]
  );

  const noneSelected = selectedCount === 0;

  return (
    <Paper elevation={2} sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {selectedCount} selected
        </Typography>

        {/* Toshl bulk controls */}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap>
          <Typography
            variant="overline"
            color="text.secondary"
            sx={{ minWidth: 70 }}>
            Toshl
          </Typography>
          <Autocomplete
            size="small"
            options={categoryOptions}
            getOptionLabel={(o) => o.label}
            sx={{ minWidth: 200 }}
            disabled={noneSelected}
            onChange={(_, value) => {
              if (value) {
                dispatch({
                  type: "BULK_SET_TOSHL_CATEGORY",
                  categoryId: value.id,
                  categoryDisplay: value.label,
                });
              }
            }}
            renderInput={(params) => (
              <TextField {...params} label="Set Category" />
            )}
          />
          <Autocomplete
            multiple
            size="small"
            options={tagOptions}
            getOptionLabel={(o) => o.label}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            sx={{ minWidth: 200 }}
            disabled={noneSelected}
            onChange={(_, values) => {
              if (values.length > 0) {
                dispatch({
                  type: "BULK_ADD_TAGS",
                  tags: values.map((v) => ({ toshlId: v.id, display: v.label })),
                });
              }
            }}
            renderInput={(params) => <TextField {...params} label="Add Tags" />}
          />
        </Stack>

        <Divider />

        {/* Splitwise bulk controls */}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap>
          <Typography
            variant="overline"
            color="text.secondary"
            sx={{ minWidth: 70 }}>
            Splitwise
          </Typography>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() =>
              dispatch({ type: "BULK_SET_SPLITWISE", enabled: true })
            }>
            Enable for selected
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() =>
              dispatch({ type: "BULK_SET_SPLITWISE", enabled: false })
            }>
            Disable for selected
          </Button>
          <Autocomplete
            size="small"
            options={friendOptions}
            getOptionLabel={(o) => o.label}
            sx={{ minWidth: 180 }}
            disabled={noneSelected}
            onChange={(_, value) => {
              if (value) {
                dispatch({
                  type: "BULK_SET_FRIEND",
                  friendId: value.id,
                  friendDisplay: value.label,
                });
              }
            }}
            renderInput={(params) => <TextField {...params} label="Set Friend" />}
          />
          <TextField
            select
            size="small"
            label="Set Split"
            sx={{ minWidth: 200 }}
            disabled={noneSelected}
            defaultValue=""
            onChange={(e) => {
              const val = e.target.value as SplitType;
              if (val) {
                dispatch({ type: "BULK_SET_SPLIT_TYPE", splitType: val });
              }
            }}>
            <MenuItem value="" disabled>
              — pick split —
            </MenuItem>
            {SPLIT_OPTIONS.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </TextField>
          <Autocomplete
            size="small"
            options={swCategoryOptions}
            getOptionLabel={(o) => o.label}
            sx={{ minWidth: 200 }}
            disabled={noneSelected}
            onChange={(_, value) => {
              if (value) {
                dispatch({
                  type: "BULK_SET_SW_CATEGORY",
                  categoryId: value.id,
                  categoryDisplay: value.label,
                });
              }
            }}
            renderInput={(params) => (
              <TextField {...params} label="Set SW Category" />
            )}
          />
        </Stack>

        <Divider />

        {/* Selection utilities */}
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button
            size="small"
            variant="outlined"
            disabled={selectedCount === rows.length}
            onClick={() => dispatch({ type: "SELECT_ALL" })}>
            Select All
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => dispatch({ type: "INVERT_SELECTION" })}>
            Invert Selection
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() => dispatch({ type: "DESELECT_ALL" })}>
            Deselect All
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() => {
              const selected = rows.filter((r) => selectedIds.has(r._id));
              if (selected.length === 0) return;
              navigator.clipboard.writeText(rowsToCsv(selected));
            }}>
            Copy Selection as CSV
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
