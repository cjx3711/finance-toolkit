/**
 * SplitSmart's /api/v1 wire types.
 *
 * Reads are snake_case and money is integer minor units; writes are camelCase.
 * That asymmetry is the server's, deliberately, so it is mirrored here rather
 * than smoothed over. See currencyMinor.ts for turning minor units into
 * something displayable.
 */

/**
 * A person from GET /friends. SplitSmart holds one `name` rather than
 * Splitwise's first/last pair, and `balances` is one entry per currency that is
 * not zero - there is no exchange-rate table, so there is no single total.
 * Positive `amountMinor` means they owe you.
 */
export type SplitSmartFriend = {
  id: string;
  email: string | null;
  name: string;
  nickname: string | null;
  is_ghost?: boolean;
  balances: {
    currencyCode: string;
    amountMinor: number;
  }[];
};

/** What to call someone: their nickname if they have one, else their name. */
export function friendName(friend: SplitSmartFriend): string {
  return friend.nickname || friend.name;
}

/**
 * An expense from GET /expenses, GET /friends/:id/expenses, or
 * GET /groups/:id/expenses. Soft-deleted rows are never returned, so there is
 * no deleted flag to check.
 */
export type SplitSmartExpense = {
  id: string;
  cost_minor: number;
  description: string;
  date: string;
  currency_code: string;
  is_payment: number;
  /** Joined from categories; the list response has no category_id. */
  category_name: string | null;
  group_name?: string | null;
  /** Splitwise's integer id when this row came from an import, else null. */
  splitwise_id: number | null;
  /** The client-owned metadata bag. Capped at 4KB by the server. */
  extra?: Record<string, unknown>;
  shares: {
    user_id: string;
    paid_share_minor: number;
    owed_share_minor: number;
  }[];
};
