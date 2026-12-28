import {
  Autocomplete,
  Button,
  Divider,
  Menu,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Tooltip,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";
import { useMemo, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { presets, SplitType } from "../splitsmartBulkAdd/split";
import { FriendPicker } from "../splitsmartBulkAdd/SplitEditor";
import { ToshlCategory, ToshlTag } from "../../hooks/useAccounts";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import type { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import type { CombinedAddAction } from "./combinedAddReducer";
import {
  CombinedBulkEdit,
  CombinedRow,
  combinedRowsToCsv,
} from "./combinedAddTypes";
import { formatNumber } from "../../formatNumber";

interface CombinedActionToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  includedIds: Set<string>;
  onAdd: (afterId: string | null) => void;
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
  includedIds,
  onAdd,
  rows,
  selectedIds,
  categories,
  allTags,
  ssCategories,
  friends,
  dispatch,
}: CombinedActionToolbarProps) {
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
  const count = selectedIds.size;
  const [matching, setMatching] = useState(false);
  const [editing, setEditing] = useState(false);
  const setIncluded = (included: boolean) => {
    dispatch({ type: "SET_INCLUDED", ids: [...selectedIds], included });
    dispatch({ type: "DESELECT_ALL" });
  };

  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const closeMenu = () => setMenu(null);
  const lastSelected = rows.filter((row) => selectedIds.has(row._id)).pop();
  const importCsv = () => dispatch({ type: "SET_STEP", step: 0 });
  return (
    <>
      <Paper
        role="region"
        aria-label="Expense actions"
        elevation={12}
        sx={{
          position: "sticky",
          alignSelf: "center",
          bottom: "max(16px, env(safe-area-inset-bottom))",
          zIndex: (theme) => theme.zIndex.appBar,
          width: "max-content",
          maxWidth: "100%",
          border: 1,
          borderColor: "divider",
          borderRadius: 3,
          p: 1,
          px: { xs: 1, sm: 1.5 },
          "& .MuiButton-root": { textTransform: "none", whiteSpace: "nowrap" },
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="center"
          gap={1}
          flexWrap="wrap"
        >
          {lastSelected ? (
            <>
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="center"
                gap={1}
                sx={{ width: { xs: "100%", sm: "auto" } }}
              >
                <Typography role="status" variant="subtitle2">
                  {formatNumber(count)} selected
                </Typography>
                <Button
                  size="small"
                  onClick={() => dispatch({ type: "DESELECT_ALL" })}
                >
                  Deselect all
                </Button>
              </Stack>
              <Button variant="contained" onClick={() => setEditing(true)}>
                Edit selected
              </Button>
              <Button
                startIcon={<AddIcon />}
                onClick={() => onAdd(lastSelected._id)}
              >
                Add below
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => onAdd(null)}
              >
                Add manually
              </Button>
              <Button onClick={importCsv}>Import CSV</Button>
            </>
          )}
          <Stack direction="row" alignItems="center">
            <Stack direction="row" sx={{ display: { xs: "none", md: "flex" } }}>
              <Tooltip title="Undo">
                <span>
                  <IconButton
                    aria-label="Undo"
                    disabled={!canUndo}
                    onClick={() => dispatch({ type: "UNDO" })}
                  >
                    <UndoIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Redo">
                <span>
                  <IconButton
                    aria-label="Redo"
                    disabled={!canRedo}
                    onClick={() => dispatch({ type: "REDO" })}
                  >
                    <RedoIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
            <IconButton
              aria-label="More expense actions"
              aria-haspopup="menu"
              aria-expanded={!!menu}
              onClick={(e) => setMenu(e.currentTarget)}
            >
              <MoreVertIcon />
            </IconButton>
          </Stack>
        </Stack>
      </Paper>
      <Menu
        anchorEl={menu}
        open={!!menu}
        onClose={closeMenu}
        onClick={closeMenu}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        {count > 0 && (
          <MenuItem onClick={() => setIncluded(true)}>
            Include selected
          </MenuItem>
        )}
        {count > 0 && (
          <MenuItem onClick={() => setIncluded(false)}>
            Exclude selected
          </MenuItem>
        )}
        {count > 0 && (
          <MenuItem
            onClick={() =>
              navigator.clipboard.writeText(
                combinedRowsToCsv(rows.filter((r) => selectedIds.has(r._id))),
              )
            }
          >
            Copy selection as CSV
          </MenuItem>
        )}
        {count > 0 && <Divider />}
        <MenuItem
          disabled={count === rows.length}
          onClick={() => dispatch({ type: "SELECT_ALL" })}
        >
          Select all
        </MenuItem>
        <MenuItem disabled={!rows.length} onClick={() => setMatching(true)}>
          Select by category or tag
        </MenuItem>
        <MenuItem
          disabled={!rows.length}
          onClick={() => dispatch({ type: "INVERT_SELECTION" })}
        >
          Invert selection
        </MenuItem>
        <Divider />
        {count > 0 && (
          <MenuItem onClick={() => onAdd(null)}>Add at end</MenuItem>
        )}
        {count > 0 && <MenuItem onClick={importCsv}>Import CSV</MenuItem>}
        <MenuItem
          disabled={rows.length < 2}
          onClick={() => dispatch({ type: "SORT_BY_DATE" })}
        >
          Sort by date
        </MenuItem>
        <MenuItem
          onClick={() =>
            dispatch({
              type: "SET_EDITOR_BUFFER",
              buffer: { kind: "csv", value: combinedRowsToCsv(rows, true) },
            })
          }
        >
          Edit CSV
        </MenuItem>
        <MenuItem
          sx={{ display: { md: "none" } }}
          disabled={!canUndo}
          onClick={() => dispatch({ type: "UNDO" })}
        >
          Undo
        </MenuItem>
        <MenuItem
          sx={{ display: { md: "none" } }}
          disabled={!canRedo}
          onClick={() => dispatch({ type: "REDO" })}
        >
          Redo
        </MenuItem>
      </Menu>
      <Dialog
        open={matching}
        onClose={() => setMatching(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Select by category or tag</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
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
                selectionOptions.find(
                  (option) => option.id === selectionValue,
                ) ?? null
              }
              onChange={(_, value) => setSelectionValue(value?.id ?? null)}
              fullWidth
              renderInput={(params) => (
                <TextField {...params} label="Matching value" />
              )}
            />
            <Button
              variant="outlined"
              disabled={!matchingIds.length}
              onClick={() => {
                setMatching(false);
                dispatch({
                  type: "SELECT_MATCHING",
                  ids: matchingIds,
                  mode: "only",
                });
              }}
            >
              Select only matches ({formatNumber(matchingIds.length)})
            </Button>
            <Button
              disabled={!matchingIds.length}
              onClick={() => {
                setMatching(false);
                dispatch({
                  type: "SELECT_MATCHING",
                  ids: matchingIds,
                  mode: "add",
                });
              }}
            >
              Add matches to selection
            </Button>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMatching(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>
      {editing && (
        <BulkEditDialog
          categories={categories}
          allTags={allTags}
          friends={friends}
          ssCategories={ssCategories}
          selectedIds={selectedIds}
          includedIds={includedIds}
          dispatch={dispatch}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

type BulkEditDialogProps = Omit<
  CombinedActionToolbarProps,
  "rows" | "canUndo" | "canRedo" | "onAdd"
> & { onClose: () => void };

function BulkEditDialog({
  categories,
  allTags,
  friends,
  ssCategories,
  selectedIds,
  includedIds,
  dispatch,
  onClose,
}: BulkEditDialogProps) {
  const [changes, setChanges] = useState<CombinedBulkEdit>({});
  const update = (patch: CombinedBulkEdit) =>
    setChanges((prev) => ({ ...prev, ...patch }));
  const count = formatNumber(selectedIds.size);
  const excluded = [...selectedIds].filter((id) => !includedIds.has(id)).length;
  const changed = Object.values(changes).some((value) =>
    Array.isArray(value) ? value.length : value !== undefined,
  );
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

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={onClose}>
      <DialogTitle>
        Edit {count} selected {selectedIds.size === 1 ? "expense" : "expenses"}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Leave fields blank to keep their current values.
          </Typography>
          <Autocomplete
            options={categoryOptions}
            size="small"
            onChange={(_, value) => update({ category: value ?? undefined })}
            renderInput={(params) => (
              <TextField {...params} label="Toshl category" />
            )}
          />
          <Autocomplete
            multiple
            filterSelectedOptions
            size="small"
            options={tagOptions}
            onChange={(_, values) =>
              update({
                tags: values.map((v) => ({ toshlId: v.id, display: v.label })),
              })
            }
            renderInput={(params) => <TextField {...params} label="Add tags" />}
          />
          <TextField
            select
            size="small"
            label="SplitSmart"
            value={
              changes.splitsmartEnabled === undefined
                ? "keep"
                : changes.splitsmartEnabled
                  ? "on"
                  : "off"
            }
            onChange={(e) =>
              update({
                splitsmartEnabled:
                  e.target.value === "keep"
                    ? undefined
                    : e.target.value === "on",
              })
            }
            helperText={
              excluded
                ? `${excluded} excluded. Only included expenses can be shared.`
                : undefined
            }
          >
            <MenuItem value="keep">Keep current setting</MenuItem>
            <MenuItem value="on" disabled={excluded === selectedIds.size}>
              Enable
            </MenuItem>
            <MenuItem value="off">Disable</MenuItem>
          </TextField>
          <Autocomplete
            size="small"
            options={ssCategoryOptions}
            onChange={(_, value) => update({ ssCategory: value ?? undefined })}
            renderInput={(params) => (
              <TextField {...params} label="SplitSmart category" />
            )}
          />
          <Stack direction="row">
            <FriendPicker
              bulk
              options={friendOptions}
              value={changes.friends ?? []}
              onChange={(friends) =>
                update({ friends: friends.length ? friends : undefined })
              }
            />
          </Stack>
          <TextField
            select
            size="small"
            label="Set split"
            value={changes.splitType ?? "keep"}
            onChange={(e) =>
              update({
                splitType:
                  e.target.value === "keep"
                    ? undefined
                    : (e.target.value as SplitType),
              })
            }
          >
            <MenuItem value="keep">Keep current split</MenuItem>
            {presets.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!changed}
          onClick={() => {
            dispatch({ type: "APPLY_BULK_EDIT", changes });
            onClose();
          }}
        >
          Apply to {count}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
