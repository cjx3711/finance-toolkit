import { useState } from "react";
import {
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogActions,
  DialogContent,
  Checkbox,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { decimalsFor, toMinor } from "../../currencyMinor";
import { useUserAccounts } from "../../hooks/useAccounts";
import { friendName, SplitSmartFriend } from "../../splitsmartApi";
import { SplitEditor } from "../splitsmartBulkAdd/SplitEditor";
import { editSplits } from "../splitsmartBulkAdd/split";
import type { SsCategory } from "../splitsmartBulkAdd/splitsmartBulkAddTypes";
import {
  CombinedRow,
  ExpenseBuffer,
  computeMatchStatusFor,
  isValidCombinedDate,
} from "./combinedAddTypes";

interface ExpenseFormProps {
  buffer: ExpenseBuffer;
  onChange: (buffer: ExpenseBuffer) => void;
  friends: SplitSmartFriend[];
  ssCategories: SsCategory[];
  onSave: (row: CombinedRow) => void;
  onCancel: () => void;
  afterDescription?: string;
}

export function ExpenseForm({
  buffer,
  onChange,
  friends,
  ssCategories,
  onSave,
  onCancel,
  afterDescription,
}: ExpenseFormProps) {
  const { currencyDecimals, categories, allTags } = useUserAccounts();
  const { row, amount, addAnother } = buffer;
  const [attempted, setAttempted] = useState(false);
  const [lastAdded, setLastAdded] = useState("");
  const decimals = decimalsFor(row.currency, currencyDecimals);
  const value = Number(amount);
  const validAmount =
    /^(?:\d+\.?\d*|\.\d+)$/.test(amount) &&
    Number.isFinite(value) &&
    value > 0 &&
    Number.isSafeInteger(toMinor(value, decimals)) &&
    Number(value.toFixed(decimals)) === value;
  const validCurrency = /^[A-Z]{3}$/.test(row.currency);
  const validDate = isValidCombinedDate(row.date);
  const valid =
    validAmount && validCurrency && validDate && !!row.description.trim();
  const update = (patch: Partial<CombinedRow>, nextAmount = amount) =>
    onChange({ ...buffer, row: { ...row, ...patch }, amount: nextAmount });
  const ssLabel = (c: SsCategory) =>
    c.parentName ? `${c.parentName} › ${c.name}` : c.name;
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      sx={{
        "& .MuiDialog-paper": {
          m: { xs: 1, sm: 4 },
          width: { xs: "calc(100% - 16px)", sm: "calc(100% - 64px)" },
        },
      }}
      onClose={onCancel}
      PaperProps={{
        component: "form",
        noValidate: true,
        onSubmit: (event: React.FormEvent) => {
          event.preventDefault();
          setAttempted(!valid);
          if (!valid) return;
          if (addAnother) setLastAdded(row.description.trim());
          onSave({
            ...row,
            description: row.description.trim(),
            amount: value,
            matchStatus: computeMatchStatusFor(row),
          });
        },
      }}
    >
      <DialogTitle>
        Add expense
        {afterDescription && (
          <Typography
            component="div"
            variant="body2"
            color="text.secondary"
            noWrap
          >
            Below {afterDescription}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent dividers sx={{ p: { xs: 1.5, sm: 2.5 } }}>
        <Stack
          key={row._id}
          spacing={2}
          sx={{ "& .MuiTextField-root": { minWidth: 0 } }}
        >
          <TextField
            size="small"
            label="Description"
            autoFocus
            required
            value={row.description}
            error={attempted && !row.description.trim()}
            onChange={(e) => update({ description: e.target.value })}
          />
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr 110px", sm: "1fr 125px 180px" },
              gap: 2,
            }}
          >
            <TextField
              size="small"
              label="Amount"
              required
              inputProps={{ inputMode: "decimal" }}
              value={amount}
              onChange={(e) => update({}, e.target.value)}
              error={attempted && !validAmount}
              helperText={
                attempted && !validAmount
                  ? `Enter a positive amount with up to ${decimals} decimal places.`
                  : undefined
              }
            />
            <TextField
              size="small"
              label="Currency"
              required
              value={row.currency}
              inputProps={{ maxLength: 3 }}
              onFocus={(e) => e.target.select()}
              error={attempted && !validCurrency}
              onChange={(e) =>
                update({ currency: e.target.value.toUpperCase() })
              }
            />
            <TextField
              size="small"
              label="Date"
              type="date"
              required
              InputLabelProps={{ shrink: true }}
              sx={{
                gridColumn: { xs: "1 / -1", sm: "auto" },
                "& input": { colorScheme: (theme) => theme.palette.mode },
              }}
              value={row.date}
              error={attempted && !validDate}
              onChange={(e) => update({ date: e.target.value })}
            />
          </Box>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 2,
            }}
          >
            <Autocomplete
              size="small"
              options={categories}
              getOptionLabel={(c) => c.name}
              value={
                categories.find((c) => c.id === row.toshlCategoryId) ?? null
              }
              onChange={(_, c) =>
                update({
                  toshlCategoryId: c?.id ?? null,
                  toshlCategoryDisplay: c?.name ?? "",
                })
              }
              renderInput={(params) => (
                <TextField {...params} label="Toshl category" />
              )}
            />
            <Autocomplete
              size="small"
              multiple
              filterSelectedOptions
              options={allTags}
              getOptionLabel={(t) => t.name}
              value={allTags.filter((t) =>
                row.tags.some((tag) => tag.toshlId === t.id),
              )}
              onChange={(_, tags) =>
                update({
                  tags: tags.map((t) => ({ toshlId: t.id, display: t.name })),
                })
              }
              renderInput={(params) => <TextField {...params} label="Tags" />}
            />
          </Box>
          <Stack spacing={1.5}>
            <Box>
              <FormControlLabel
                control={
                  <Switch
                    inputProps={{ role: "switch" }}
                    checked={row.splitsmartEnabled}
                    onChange={(_, checked) =>
                      update({ splitsmartEnabled: checked })
                    }
                  />
                }
                label="Share on SplitSmart"
              />
              <Typography variant="body2" color="text.secondary">
                {row.splitsmartEnabled
                  ? "Toshl records only your share."
                  : "Toshl records the full amount."}
              </Typography>
            </Box>
            {row.splitsmartEnabled && (
              <SplitEditor
                row={{ ...row, amount: validAmount ? Number(amount) : 0 }}
                options={friends.map((f) => ({
                  id: f.id,
                  label: friendName(f),
                }))}
                selected={false}
                dispatch={(action) =>
                  update(editSplits([row], new Set(), action)[0])
                }
              >
                <Autocomplete
                  size="small"
                  sx={{ flex: "1 1 200px", minWidth: 0 }}
                  options={ssCategories}
                  getOptionLabel={ssLabel}
                  value={
                    ssCategories.find((c) => c.id === row.ssCategoryId) ?? null
                  }
                  onChange={(_, c) =>
                    update({
                      ssCategoryId: c?.id ?? null,
                      ssCategoryDisplay: c ? ssLabel(c) : "",
                    })
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      variant="standard"
                      label="SplitSmart category"
                    />
                  )}
                />
              </SplitEditor>
            )}
          </Stack>
          {attempted && !valid && (
            <Typography role="alert" color="error" variant="body2">
              Check the highlighted fields before continuing.
            </Typography>
          )}
        </Stack>
        {lastAdded && (
          <Typography
            role="status"
            variant="body2"
            color="success.main"
            noWrap
            sx={{ mt: 1 }}
          >
            Added {lastAdded} to the draft.
          </Typography>
        )}
      </DialogContent>
      <DialogActions
        disableSpacing
        sx={{
          gap: 1,
          flexWrap: "wrap",
          p: 1.5,
          "& .MuiButton-root": { textTransform: "none" },
        }}
      >
        <FormControlLabel
          sx={{ m: 0, mr: "auto" }}
          control={
            <Checkbox
              checked={addAnother}
              onChange={(_, checked) =>
                onChange({ ...buffer, addAnother: checked })
              }
            />
          }
          label="Add another"
        />
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="contained">
          {addAnother ? "Add expense" : "Add and close"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
