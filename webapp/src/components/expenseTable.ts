import type { SxProps, Theme } from "@mui/material";

// Keep one set of controls at every width. Compact rows use the cell's
// data-label in place of its column heading, with checkboxes beside the date.
export const expenseTableSx: SxProps<Theme> = {
  "& td": { overflowWrap: "anywhere" },
  "@media (max-width: 1023px)": {
    display: "block",
    "& thead, & thead tr": { display: "block" },
    "& thead th": { display: "none" },
    "& thead th.MuiTableCell-paddingCheckbox": {
      display: "flex",
      alignItems: "center",
      position: "static",
      gap: 1,
      mb: 1,
      width: "100%",
      border: 0,
      p: 0,
      "&::after": { content: '"Select all"', typography: "body2" },
    },
    "& tbody": { display: "grid", gap: 1.5 },
    "& tbody tr": {
      display: "grid",
      gridTemplateColumns: "auto 1fr",
      alignItems: "center",
      columnGap: 1,
      rowGap: 1,
      p: 1.5,
      border: 1,
      borderColor: "divider",
      borderRadius: 1,
      minWidth: 0,
    },
    "& tbody td": {
      gridColumn: "1 / -1",
      minWidth: 0,
      p: 0,
      border: 0,
      textAlign: "left",
    },
    "& tbody td.MuiTableCell-paddingCheckbox": {
      gridColumn: "1",
      width: "auto",
      "& .MuiCheckbox-root": { m: 0, p: 0.5 },
    },
    "& tbody td.MuiTableCell-paddingCheckbox + td": { gridColumn: "2" },
    "& tbody td[data-label]": {
      display: "grid",
      gridTemplateColumns: "minmax(72px, 32%) minmax(0, 1fr)",
      gap: 1,
      alignItems: "baseline",
      "&::before": {
        content: "attr(data-label)",
        color: "text.secondary",
        typography: "caption",
      },
    },
    "& tbody td[data-label] > *": { minWidth: 0 },
  },
};
