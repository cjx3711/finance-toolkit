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
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";
import { useMemo, useState } from "react";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import {
  SsCategory,
  SplitType,
} from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import type { CombinedAddAction } from "./combinedAddReducer";
import { CombinedRow, combinedRowsToCsv } from "./combinedAddTypes";
import { formatNumber } from "../../formatNumber";

interface CombinedActionToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  selectedCount: number;
  rows: CombinedRow[];
  selectedIds: Set<string>;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  ssCategories: SsCategory[];
  friends: SplitSmartFriend[];
  dispatch: React.Dispatch<CombinedAddAction>;
}

const SPLIT_OPTIONS: { value: SplitType; label: string }[] = [
  { value: "i_paid_50_50", label: "I paid, 50:50 split" },
  { value: "they_paid_50_50", label: "They paid, 50:50 split" },
  { value: "they_owe_me_all", label: "Other party owes me everything" },
  { value: "i_owe_them_all", label: "I owe other party everything" },
];

export function CombinedActionToolbar({
  canUndo,
  canRedo,
  selectedCount,
  rows,
  selectedIds,
  categories,
  allTags,
  ssCategories,
  friends,
  dispatch,
}: CombinedActionToolbarProps) {
  const categoryOptions = useMemo(
    () => categories.map((c) => ({ id: c.id, label: c.name })),
    [categories],
  );

  const tagOptions = useMemo(
    () => allTags.map((t) => ({ id: t.id, label: t.name })),
    [allTags],
  );

  const ssCategoryOptions = useMemo(
    () =>
      ssCategories.map((c) => ({
        id: c.id,
        label: c.parentName ? `${c.parentName} › ${c.name}` : c.name,
      })),
    [ssCategories],
  );

  const friendOptions = useMemo(
    () =>
      friends.map((f) => ({
        id: f.id,
        label: friendName(f),
      })),
    [friends],
  );

  const [selectionKind, setSelectionKind] = useState<
    "category" | "tag" | "ssCategory"
  >("category");
  const [selectionValue, setSelectionValue] = useState<string | null>(null);
  const selectionOptions = useMemo(() => {
    const options = new Map<string, string>();
    for (const row of rows) {
      if (selectionKind === "tag") {
        for (const tag of row.tags)
          options.set(tag.toshlId ?? `name:${tag.display}`, tag.display);
      } else if (selectionKind === "category") {
        options.set(
          row.toshlCategoryId ?? `name:${row.toshlCategoryDisplay}`,
          row.toshlCategoryDisplay || "Uncategorized",
        );
      } else {
        options.set(
          row.ssCategoryId?.toString() ?? `name:${row.ssCategoryDisplay}`,
          row.ssCategoryDisplay || "Uncategorized",
        );
      }
    }
    return [...options]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, selectionKind]);
  const matchingIds = rows
    .filter((row) =>
      selectionKind === "tag"
        ? row.tags.some(
            (tag) => (tag.toshlId ?? `name:${tag.display}`) === selectionValue,
          )
        : selectionKind === "category"
          ? (row.toshlCategoryId ?? `name:${row.toshlCategoryDisplay}`) ===
            selectionValue
          : (row.ssCategoryId?.toString() ??
              `name:${row.ssCategoryDisplay}`) === selectionValue,
    )
    .map((row) => row._id);
  const noneSelected = selectedCount === 0;

  return (
    <Paper elevation={2} sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {formatNumber(selectedCount)} selected
        </Typography>

        <Stack
          direction="row"
          spacing={2}
          flexWrap="wrap"
          useFlexGap
          alignItems="center"
        >
          <TextField
            select
            size="small"
            label="Select by"
            value={selectionKind}
            sx={{ minWidth: 180 }}
            onChange={(event) => {
              setSelectionKind(event.target.value as typeof selectionKind);
              setSelectionValue(null);
            }}
          >
            <MenuItem value="category">Toshl category</MenuItem>
            <MenuItem value="tag">Tag</MenuItem>
            <MenuItem value="ssCategory">SplitSmart category</MenuItem>
          </TextField>
          <Autocomplete
            size="small"
            options={selectionOptions}
            getOptionLabel={(option) => option.label}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            value={
              selectionOptions.find((option) => option.id === selectionValue) ??
              null
            }
            onChange={(_, value) => setSelectionValue(value?.id ?? null)}
            sx={{ minWidth: 230 }}
            renderInput={(params) => (
              <TextField {...params} label="Matching value" />
            )}
          />
          <Button
            variant="outlined"
            disabled={!matchingIds.length}
            onClick={() =>
              dispatch({
                type: "SELECT_MATCHING",
                ids: matchingIds,
                mode: "only",
              })
            }
          >
            Select only matches ({formatNumber(matchingIds.length)})
          </Button>
          <Button
            disabled={!matchingIds.length}
            onClick={() =>
              dispatch({
                type: "SELECT_MATCHING",
                ids: matchingIds,
                mode: "add",
              })
            }
          >
            Add matches to selection
          </Button>
        </Stack>
        <Divider />

        {/* Toshl bulk controls */}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap
        >
          <Typography
            variant="overline"
            color="text.secondary"
            sx={{ minWidth: 70 }}
          >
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
                  tags: values.map((v) => ({
                    toshlId: v.id,
                    display: v.label,
                  })),
                });
              }
            }}
            renderInput={(params) => <TextField {...params} label="Add Tags" />}
          />
        </Stack>

        <Divider />

        {/* SplitSmart bulk controls */}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          flexWrap="wrap"
          useFlexGap
        >
          <Typography
            variant="overline"
            color="text.secondary"
            sx={{ minWidth: 70 }}
          >
            SplitSmart
          </Typography>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() =>
              dispatch({ type: "BULK_SET_SPLITSMART", enabled: true })
            }
          >
            Enable for selected
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() =>
              dispatch({ type: "BULK_SET_SPLITSMART", enabled: false })
            }
          >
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
            renderInput={(params) => (
              <TextField {...params} label="Set Friend" />
            )}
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
            }}
          >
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
            options={ssCategoryOptions}
            getOptionLabel={(o) => o.label}
            sx={{ minWidth: 200 }}
            disabled={noneSelected}
            onChange={(_, value) => {
              if (value) {
                dispatch({
                  type: "BULK_SET_SS_CATEGORY",
                  categoryId: value.id,
                  categoryDisplay: value.label,
                });
              }
            }}
            renderInput={(params) => (
              <TextField {...params} label="Set SplitSmart category" />
            )}
          />
        </Stack>

        <Divider />

        <Stack direction="row" spacing={1}>
          <Button
            startIcon={<UndoIcon />}
            disabled={!canUndo}
            onClick={() => dispatch({ type: "UNDO" })}
          >
            Undo
          </Button>
          <Button
            startIcon={<RedoIcon />}
            disabled={!canRedo}
            onClick={() => dispatch({ type: "REDO" })}
          >
            Redo
          </Button>
        </Stack>

        {/* Selection utilities */}
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button
            size="small"
            variant="outlined"
            disabled={selectedCount === rows.length}
            onClick={() => dispatch({ type: "SELECT_ALL" })}
          >
            Select All
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => dispatch({ type: "INVERT_SELECTION" })}
          >
            Invert Selection
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() => dispatch({ type: "DESELECT_ALL" })}
          >
            Deselect All
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={noneSelected}
            onClick={() => {
              const selected = rows.filter((r) => selectedIds.has(r._id));
              if (selected.length === 0) return;
              navigator.clipboard.writeText(combinedRowsToCsv(selected));
            }}
          >
            Copy Selection as CSV
          </Button>
          <Button
            variant="outlined"
            onClick={() =>
              dispatch({
                type: "SET_EDITOR_BUFFER",
                buffer: { kind: "csv", value: combinedRowsToCsv(rows, true) },
              })
            }
          >
            Edit CSV
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
