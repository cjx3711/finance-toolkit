import {
  Autocomplete,
  Button,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type Dispatch, type ReactNode } from "react";
import { decimalsFor, formatMinorAmount } from "../../currencyMinor";
import { useUserAccounts } from "../../hooks/useAccounts";
import {
  computeSplitShares,
  FriendOption,
  SplitEdit,
  splitFriends,
  splitPayer,
  SplitSettings,
  SplitType,
  validSplit,
} from "./split";

const presets: { value: SplitType; label: string }[] = [
  { value: "i_paid_50_50", label: "Equal · I paid" },
  { value: "they_paid_50_50", label: "Equal · friend paid" },
  { value: "they_owe_me_all", label: "Friends owe me all" },
  { value: "i_owe_them_all", label: "I owe it all" },
];

interface FriendPickerProps {
  options: FriendOption[];
  value: FriendOption[];
  onChange: (friends: FriendOption[]) => void;
  disabled?: boolean;
  bulk?: boolean;
  error?: boolean;
}

function FriendPicker({
  options,
  value,
  onChange,
  disabled,
  bulk,
  error,
}: FriendPickerProps) {
  return (
    <Autocomplete
      multiple
      disableCloseOnSelect
      filterSelectedOptions
      size="small"
      options={options}
      value={value}
      disabled={disabled}
      getOptionKey={(o) => o.id}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onChange={(_, friends) => onChange(friends)}
      sx={{
        flex: "1 1 195px",
        minWidth: 0,
        "& .MuiChip-root": { height: "auto", minHeight: 24 },
        "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere" },
        "& .MuiAutocomplete-inputRoot .MuiAutocomplete-input": { minWidth: 88 },
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          variant={bulk ? "outlined" : "standard"}
          label={bulk ? "Set friends" : "Split with"}
          placeholder={value.length ? "Add friend" : "Choose friends"}
          error={error}
        />
      )}
    />
  );
}

interface BulkSplitControlsProps {
  options: FriendOption[];
  disabled: boolean;
  dispatch: Dispatch<SplitEdit>;
}

export function BulkSplitControls({
  options,
  disabled,
  dispatch,
}: BulkSplitControlsProps) {
  const [friends, setFriends] = useState<FriendOption[]>([]);
  return (
    <>
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        sx={{ flex: "1 1 260px", minWidth: 0, maxWidth: "100%" }}
      >
        <FriendPicker
          bulk
          options={options}
          value={friends}
          onChange={setFriends}
          disabled={disabled}
        />
        <Button
          size="small"
          variant="outlined"
          disabled={disabled || !friends.length}
          onClick={() => {
            dispatch({ type: "BULK_SET_FRIENDS", friends });
            setFriends([]);
          }}
        >
          Apply
        </Button>
      </Stack>
      <TextField
        select
        size="small"
        label="Set split"
        sx={{ minWidth: 125 }}
        disabled={disabled}
        value=""
        onChange={(e) =>
          dispatch({
            type: "BULK_SET_SPLIT_TYPE",
            splitType: e.target.value as SplitType,
          })
        }
      >
        {presets.map((opt) => (
          <MenuItem key={opt.value} value={opt.value}>
            {opt.label}
          </MenuItem>
        ))}
      </TextField>
    </>
  );
}

interface SplitEditorProps {
  row: SplitSettings & { _id: string; amount: number; currency: string };
  options: FriendOption[];
  selected: boolean;
  dispatch: Dispatch<SplitEdit>;
  children?: ReactNode;
}

export function SplitEditor({
  row,
  options,
  selected,
  dispatch,
  children,
}: SplitEditorProps) {
  const { currencyDecimals } = useUserAccounts();
  const decimals = decimalsFor(row.currency, currencyDecimals);
  const format = (minor: number) =>
    `${formatMinorAmount(minor, decimals)} ${row.currency}`;
  const friends = splitFriends(row);
  const shares = computeSplitShares(row, decimals);
  const payer = splitPayer(row);
  const custom = row.splitType === "custom";
  const valid = validSplit(row);
  const people = [
    {
      id: null,
      label: "You",
      shares: row.myShares,
      owedMinor: shares.meOwedMinor,
    },
    ...friends.map((f, i) => ({
      ...f,
      owedMinor: shares.friends[i].owedMinor,
    })),
  ];

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" gap={1.5} alignItems="flex-end" flexWrap="wrap">
        <FriendPicker
          options={options}
          value={friends}
          error={selected && !friends.length}
          onChange={(friends) =>
            dispatch({ type: "SET_ROW_FRIENDS", id: row._id, friends })
          }
        />
        <TextField
          select
          size="small"
          variant="standard"
          label="Split"
          value={row.splitType}
          onChange={(e) =>
            dispatch({
              type: "SET_ROW_SPLIT_TYPE",
              id: row._id,
              splitType: e.target.value as SplitType,
            })
          }
          sx={{ flex: "1 1 165px", minWidth: 160 }}
        >
          {presets.map((opt) => (
            <MenuItem key={opt.value} value={opt.value}>
              {opt.label}
            </MenuItem>
          ))}
          <MenuItem value="custom">Custom shares</MenuItem>
        </TextField>
        {friends.length > 0 && (custom || payer !== null) && (
          <TextField
            select
            size="small"
            variant="standard"
            label="Paid by"
            value={payer ?? "me"}
            onChange={(e) =>
              dispatch({
                type: "SET_ROW_PAYER",
                id: row._id,
                payerId: e.target.value === "me" ? null : e.target.value,
              })
            }
            sx={{
              flex: "1 1 180px",
              minWidth: 0,
              "&& .MuiSelect-select": {
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                height: "auto",
              },
            }}
          >
            {custom && <MenuItem value="me">You</MenuItem>}
            {friends.map((f) => (
              <MenuItem key={f.id} value={f.id}>
                {f.label}
              </MenuItem>
            ))}
          </TextField>
        )}
        {children}
        {valid && !custom && friends.length === 1 && (
          <Typography variant="body2">
            Your share: {format(shares.meOwedMinor)}
          </Typography>
        )}
      </Stack>
      {friends.length > 0 && (custom || friends.length > 1) && (
        <Stack direction="row" gap={1.5} flexWrap="wrap" alignItems="flex-end">
          {people.map((person) =>
            custom ? (
              <TextField
                key={person.id ?? "me"}
                size="small"
                label={
                  person.id === null
                    ? "Your shares"
                    : `${person.label}’s shares`
                }
                type="number"
                value={person.shares}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  dispatch({
                    type: "SET_ROW_CUSTOM_SHARES",
                    id: row._id,
                    friendId: person.id,
                    shares: Math.max(0, Number(e.target.value)),
                  })
                }
                inputProps={{ min: 0, step: "any" }}
                helperText={valid ? format(person.owedMinor) : undefined}
                FormHelperTextProps={{
                  sx: { mx: 0, fontWeight: 500, color: "text.primary" },
                }}
                sx={{
                  width: { xs: "calc(50% - 6px)", sm: 150 },
                  minWidth: 0,
                  "& .MuiInputLabel-root": {
                    position: "static",
                    transform: "none",
                    maxWidth: "100%",
                    typography: "caption",
                    whiteSpace: "normal",
                    overflowWrap: "anywhere",
                    mb: 0.5,
                  },
                  "& legend": { display: "none" },
                  "& fieldset": { top: 0 },
                }}
              />
            ) : (
              <Typography variant="body2" key={person.id ?? "me"}>
                {person.label} · {format(person.owedMinor)}
              </Typography>
            ),
          )}
          {custom && !valid && (
            <Typography variant="body2" color="error">
              Give at least one person a positive share.
            </Typography>
          )}
        </Stack>
      )}
    </Stack>
  );
}
