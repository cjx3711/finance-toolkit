import {
  Autocomplete,
  Button,
  Divider,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";
import { useMemo, useState } from "react";
import { BulkSplitControls } from "../splitsmartBulkAdd/SplitEditor";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import type { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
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
  const compact = useMediaQuery(useTheme().breakpoints.down("md"));
  const [expanded, setExpanded] = useState(false);

  return (
    <Paper elevation={2} sx={{ p: 2 }}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
        gap={1}
      >
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {formatNumber(selectedCount)} selected
        </Typography>
        {compact && (
          <Button
            size="small"
            variant="outlined"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Hide bulk actions" : "Bulk actions"}
          </Button>
        )}
      </Stack>
      <Stack
        spacing={2}
        sx={{ mt: 2, display: compact && !expanded ? "none" : "flex" }}
      >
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
          <BulkSplitControls
            options={friendOptions}
            disabled={noneSelected}
            dispatch={dispatch}
          />
          <Autocomplete
            size="small"
            options={ssCategoryOptions}
            getOptionLabel={(o) => o.label}
            sx={{ minWidth: 180 }}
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
              <TextField {...params} label="Set category" />
            )}
          />
        </Stack>

        <Divider />

        <Stack direction="row" gap={1} flexWrap="wrap">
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
          <Divider
            orientation="vertical"
            flexItem
            sx={{ display: { xs: "none", md: "block" } }}
          />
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
