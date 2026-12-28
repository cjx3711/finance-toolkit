import { toMinor } from "../../currencyMinor";

export type SplitType =
  | "they_owe_me_all"
  | "i_owe_them_all"
  | "i_paid_50_50"
  | "they_paid_50_50"
  | "custom";

export type FriendOption = { id: string; label: string };
type SplitFriend = FriendOption & { shares: number };

// Keep the first friend in the original fields so saved rows and undo history
// from before multi-person splits work without a migration.
export type SplitSettings = {
  friendId: string | null;
  friendDisplay: string;
  theirShares: number;
  additionalFriends?: SplitFriend[];
  friendPayerId?: string;
  splitType: SplitType;
  customPayer: "me" | "them";
  myShares: number;
};

export function splitFriends(row: SplitSettings): SplitFriend[] {
  if (!row.friendId) return [];
  return [
    { id: row.friendId, label: row.friendDisplay, shares: row.theirShares },
    ...(row.additionalFriends ?? []),
  ];
}

export function splitPayer(row: SplitSettings) {
  const friendPaid =
    row.splitType === "they_paid_50_50" ||
    row.splitType === "i_owe_them_all" ||
    (row.splitType === "custom" && row.customPayer === "them");
  return friendPaid ? (row.friendPayerId ?? row.friendId) : null;
}

export type SplitEdit =
  | { type: "SET_ROW_FRIENDS"; id: string; friends: FriendOption[] }
  | { type: "SET_ROW_SPLIT_TYPE"; id: string; splitType: SplitType }
  | { type: "SET_ROW_PAYER"; id: string; payerId: string | null }
  | {
      type: "SET_ROW_CUSTOM_SHARES";
      id: string;
      friendId: string | null;
      shares: number;
    }
  | { type: "BULK_SET_FRIENDS"; friends: FriendOption[] }
  | { type: "BULK_SET_SPLIT_TYPE"; splitType: SplitType };

export function withSplitFriends<T extends SplitSettings>(
  row: T,
  options: FriendOption[],
): T {
  const previous = splitFriends(row);
  const [first, ...additionalFriends] = options.map(({ id, label }) => ({
    id,
    label,
    shares: previous.find((f) => f.id === id)?.shares ?? 1,
  }));
  const payerId = row.friendPayerId ?? splitPayer(row);
  const payer = options.find((f) => f.id === payerId);
  return {
    ...row,
    friendId: first?.id ?? null,
    friendDisplay: first?.label ?? "",
    theirShares: first?.shares ?? 1,
    additionalFriends,
    friendPayerId: payer?.id,
  };
}

function validWeight(value: number) {
  return Number.isFinite(value) && value >= 0;
}

export function editSplits<T extends SplitSettings & { _id: string }>(
  rows: T[],
  selectedIds: Set<string>,
  action: SplitEdit,
): T[] {
  if (action.type === "SET_ROW_CUSTOM_SHARES" && !validWeight(action.shares))
    return rows;
  return rows.map((row) => {
    if ("id" in action ? action.id !== row._id : !selectedIds.has(row._id))
      return row;
    switch (action.type) {
      case "SET_ROW_FRIENDS":
      case "BULK_SET_FRIENDS":
        return withSplitFriends(row, action.friends);
      case "SET_ROW_SPLIT_TYPE":
      case "BULK_SET_SPLIT_TYPE":
        return {
          ...row,
          splitType: action.splitType,
          customPayer:
            action.splitType === "custom"
              ? splitPayer(row)
                ? "them"
                : "me"
              : row.customPayer,
        };
      case "SET_ROW_PAYER":
        return {
          ...row,
          customPayer: action.payerId ? "them" : "me",
          friendPayerId: action.payerId ?? undefined,
        };
      case "SET_ROW_CUSTOM_SHARES":
        if (action.friendId === null)
          return { ...row, myShares: action.shares };
        if (action.friendId === row.friendId)
          return { ...row, theirShares: action.shares };
        return {
          ...row,
          additionalFriends: row.additionalFriends?.map((f) =>
            f.id === action.friendId ? { ...f, shares: action.shares } : f,
          ),
        };
    }
  });
}

export function validSplit(row: SplitSettings): boolean {
  const friends = splitFriends(row);
  const ids = new Set(friends.map((f) => f.id));
  if (!ids.size || ids.size !== friends.length || ids.has("")) return false;
  const payer = splitPayer(row);
  if (payer !== null && !ids.has(payer)) return false;
  if (row.splitType !== "custom") return true;
  const weights = [row.myShares, ...friends.map((f) => f.shares)];
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.every(validWeight) && Number.isFinite(total) && total > 0;
}

// Allocate leftover minor units by largest fractional remainder. In a tie,
// equal splits give the friend the odd unit, custom splits give it to me,
// preserving both two-person rounding rules.
function allocate(cost: number, weights: number[], custom: boolean) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total || !Number.isFinite(total)) return weights.map(() => 0);
  const exact = weights.map((w) => {
    const product = cost * w;
    return Number.isFinite(product) ? product / total : cost * (w / total);
  });
  const owed = exact.map(Math.floor);
  const remaining = cost - owed.reduce((a, b) => a + b, 0);
  const order = exact.map((value, i) => ({ i, fraction: value - owed[i] }));
  order.sort(
    (a, b) => b.fraction - a.fraction || (custom ? a.i - b.i : b.i - a.i),
  );
  for (const { i } of order.slice(0, remaining)) owed[i]++;
  return owed;
}

export function computeSplitShares(
  row: SplitSettings & { amount: number },
  decimals: number,
) {
  const costMinor = toMinor(row.amount, decimals);
  const friends = splitFriends(row);
  const custom = row.splitType === "custom";
  const weights = custom
    ? [row.myShares, ...friends.map((f) => f.shares)]
    : [
        row.splitType === "they_owe_me_all" ? 0 : 1,
        ...friends.map(() => (row.splitType === "i_owe_them_all" ? 0 : 1)),
      ];
  const owed = allocate(costMinor, weights, custom);
  const payerId = splitPayer(row);
  return {
    costMinor,
    mePaidMinor: payerId === null ? costMinor : 0,
    meOwedMinor: owed[0],
    friends: friends.map((f, i) => ({
      id: f.id,
      label: f.label,
      paidMinor: f.id === payerId ? costMinor : 0,
      owedMinor: owed[i + 1],
    })),
  };
}

export type SsSplitShares = ReturnType<typeof computeSplitShares>;

export function expensePath(shares: SsSplitShares) {
  return shares.friends.length === 1
    ? `/api/splitsmart/friends/${shares.friends[0].id}/expenses`
    : "/api/splitsmart/expenses";
}

export function toExpenseBody(
  row: {
    description: string;
    date: string;
    currency: string;
    categoryId: number | null;
  },
  shares: SsSplitShares,
  myUserId: string,
  extra?: Record<string, unknown>,
) {
  return {
    description: row.description,
    date: row.date,
    costMinor: shares.costMinor,
    currencyCode: row.currency,
    categoryId: row.categoryId,
    splitType: "exact" as const,
    participants: [
      {
        userId: myUserId,
        paidMinor: shares.mePaidMinor,
        input: shares.meOwedMinor,
      },
      ...shares.friends.map((f) => ({
        userId: f.id,
        paidMinor: f.paidMinor,
        input: f.owedMinor,
      })),
    ],
    ...(extra ? { extra } : {}),
  };
}

export const presets: { value: SplitType; label: string }[] = [
  { value: "i_paid_50_50", label: "Equal · I paid" },
  { value: "they_paid_50_50", label: "Equal · friend paid" },
  { value: "they_owe_me_all", label: "Friends owe me all" },
  { value: "i_owe_them_all", label: "I owe it all" },
];
