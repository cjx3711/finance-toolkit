import {
  Box,
  Button,
  CircularProgress,
  Container,
  FormControlLabel,
  Modal,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AccountState,
  ToshlExpense,
  useUserAccounts,
} from "./hooks/useAccounts";

import { AddExpenseForm } from "./components/AddExpenseForm";
import { Expense, ExpenseListItem } from "./components/ExpenseListItem";
import { friendName, SplitSmartFriend } from "./splitsmartApi";
import { SplitSmartExpense } from "./components/splitsmartBulkAdd/splitsmartBulkAddTypes";
import { decimalsFor, formatMinorAmount, fromMinorNumber } from "./currencyMinor";
import { format, subDays } from "date-fns";
import { formatNumber } from "./formatNumber";

// --- State & Reducer ---

type State = {
  friend: SplitSmartFriend | null;
  expenses: Expense[];
  latestExpenseDate: string | null;
  existingEntriesOnToshl: ToshlExpense[];
  toshlCheckStatus: "idle" | "checking" | "complete";
  toshlCheckRange: { from: string; to: string } | null;
  selectedExpense: Expense | null;
  page: number;
  showInvolved: boolean;
};

type Action =
  | { type: "SET_FRIEND"; friend: SplitSmartFriend }
  | { type: "PAGE_FETCH_STARTED" }
  | { type: "SET_EXPENSES"; expenses: Expense[]; latestExpenseDate: string }
  | { type: "TOSHL_CHECK_STARTED" }
  | { type: "TOSHL_WINDOW_SCANNING"; range: { from: string; to: string }; entries: ToshlExpense[] }
  | { type: "TOSHL_CHECK_COMPLETE" }
  | { type: "SELECT_EXPENSE"; expense: Expense }
  | { type: "DESELECT_EXPENSE" }
  | { type: "PREVIOUS_EXPENSE" }
  | { type: "NEXT_EXPENSE" }
  | { type: "SET_PAGE"; page: number }
  | { type: "SET_SHOW_INVOLVED"; show: boolean };

const initialState: State = {
  friend: null,
  expenses: [],
  latestExpenseDate: null,
  existingEntriesOnToshl: [],
  toshlCheckStatus: "idle",
  toshlCheckRange: null,
  selectedExpense: null,
  page: 0,
  showInvolved: true,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "SET_FRIEND":
      return { ...state, friend: action.friend };

    case "PAGE_FETCH_STARTED":
      return {
        ...state,
        expenses: [],
        latestExpenseDate: null,
        existingEntriesOnToshl: [],
        toshlCheckStatus: "idle",
        toshlCheckRange: null,
      };

    case "SET_EXPENSES":
      return {
        ...state,
        expenses: action.expenses,
        latestExpenseDate: action.latestExpenseDate,
      };

    case "TOSHL_CHECK_STARTED":
      return {
        ...state,
        existingEntriesOnToshl: [],
        toshlCheckStatus: "checking",
        toshlCheckRange: null,
      };

    case "TOSHL_WINDOW_SCANNING":
      return {
        ...state,
        toshlCheckRange: action.range,
        existingEntriesOnToshl: action.entries,
      };

    case "TOSHL_CHECK_COMPLETE":
      return { ...state, toshlCheckStatus: "complete" };

    case "SELECT_EXPENSE":
      return { ...state, selectedExpense: action.expense };

    case "DESELECT_EXPENSE":
      return { ...state, selectedExpense: null };

    case "PREVIOUS_EXPENSE": {
      if (!state.selectedExpense) return state;
      const list = state.showInvolved ? state.expenses.filter(e => e.involved) : state.expenses;
      const idx = list.findIndex(e => e.id === state.selectedExpense!.id);
      if (idx <= 0) return state;
      return { ...state, selectedExpense: list[idx - 1] };
    }

    case "NEXT_EXPENSE": {
      if (!state.selectedExpense) return state;
      const list = state.showInvolved ? state.expenses.filter(e => e.involved) : state.expenses;
      const idx = list.findIndex(e => e.id === state.selectedExpense!.id);
      if (idx === -1 || idx === list.length - 1) return state;
      return { ...state, selectedExpense: list[idx + 1] };
    }

    case "SET_PAGE":
      return { ...state, page: action.page };

    case "SET_SHOW_INVOLVED":
      return { ...state, showInvolved: action.show };

    default:
      return state;
  }
}

// --- Component ---

export function Friend() {
  const { friendId } = useParams();
  const [state, dispatch] = useReducer(reducer, initialState);
  const {
    friend,
    expenses,
    latestExpenseDate,
    existingEntriesOnToshl,
    toshlCheckStatus,
    toshlCheckRange,
    selectedExpense,
    page,
    showInvolved,
  } = state;

  const activeList = showInvolved ? expenses.filter(e => e.involved) : expenses;
  const selectedIdx = selectedExpense ? activeList.findIndex(e => e.id === selectedExpense.id) : -1;

  const count = 30;
  // Ref keeps the current expenses list accessible inside the Toshl effect
  // without making it a dependency (which would cause a re-run on every render).
  const expensesRef = useRef<Expense[]>([]);

  const {
    userAccounts,
    accountState,
    loadUserAccounts,
    selectedTag,
    currencyDecimals,
  } = useUserAccounts();
  // Expense `shares` carry user ids only, so names for the "friends" field on
  // a Toshl entry come from here. A friend screen can show group expenses, so
  // the whole related-people list is needed, not just this one friend.
  const [namesById, setNamesById] = useState<Map<string, string>>(new Map());
  const navigate = useNavigate();

  // Effect: redirect to home if accounts are not configured
  useEffect(() => {
    async function checkUserAccount() {
      if (accountState !== AccountState.SET) {
        if (!(await loadUserAccounts())) {
          navigate("/");
        }
      }
    }
    checkUserAccount();
  }, [accountState, loadUserAccounts, navigate]);

  // Effect: build the id -> name map used to label who was on each expense
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/splitsmart/friends", {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("splitsmartAPIKey")}`,
      },
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        const names = new Map<string, string>();
        ((data.friends ?? []) as SplitSmartFriend[]).forEach((f) => {
          names.set(f.id, friendName(f));
        });
        setNamesById(names);
      })
      .catch((err) => {
        if (err.name !== "AbortError") console.error(err);
      });
    return () => controller.abort();
  }, []);

  // Effect: fetch friend details and expenses for the current page
  useEffect(() => {
    if (friendId === undefined) return;

    const controller = new AbortController();
    const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");

    dispatch({ type: "PAGE_FETCH_STARTED" });
    expensesRef.current = [];

    fetch(`/api/splitsmart/friends/${friendId}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${splitsmartAPIKey}`,
      },
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        dispatch({ type: "SET_FRIEND", friend: data.friend as SplitSmartFriend });
      })
      .catch((err) => {
        if (err.name !== "AbortError") console.error(err);
      });

    fetch(
      `/api/splitsmart/expenses?friend_id=${friendId}&is_payment=0&limit=${count}&offset=${
        page * count
      }`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${splitsmartAPIKey}`,
        },
        signal: controller.signal,
      }
    )
      .then((res) => res.json())
      .then((data) => {
        if (controller.signal.aborted) return;

        // Soft-deleted rows never reach the client, so there is no deleted_at
        // to skip here the way the Splitwise list needed.
        const expensesArr: SplitSmartExpense[] = data.expenses ?? [];
        const normalisedExpenseArray: Expense[] = [];
        for (const e of expensesArr) {
          const decimals = decimalsFor(e.currency_code, currencyDecimals);
          const myShare = e.shares.find(
            (s) => s.user_id === userAccounts.splitsmart.id
          );

          const expense: Expense = {
            id: e.id,
            // ?? null so a server that predates the splitwise_id field
            // degrades to "no legacy match" rather than comparing undefined.
            splitwiseId: e.splitwise_id ?? null,
            category: e.category_name ?? "",
            description: e.description,
            currency: e.currency_code,
            total_amount: fromMinorNumber(e.cost_minor, decimals),
            date: e.date.split("T")[0],
            // Everyone on the bill except me, by name. `shares` carries ids
            // only, so the names come from the friends list.
            friends: e.shares
              .filter((s) => s.user_id !== userAccounts.splitsmart.id)
              .map((s) => namesById.get(s.user_id) ?? s.user_id),
            share_amount: myShare
              ? fromMinorNumber(myShare.owed_share_minor, decimals)
              : 0,
            involved: false,
          };

          if (expense.share_amount > 0) {
            expense.involved = true;
          }
          normalisedExpenseArray.push(expense);
        }

        expensesRef.current = normalisedExpenseArray;

        // A page can legitimately be empty - past the last page, or a friend
        // whose only shared rows are settle-ups, which is_payment=0 filters
        // out. reduce with no initial value throws on an empty array, and the
        // Toshl scan already treats an empty date as "nothing to check".
        const latestExpenseDate = normalisedExpenseArray.reduce(
          (latest, e) => (e.date > latest ? e.date : latest),
          ""
        );
        dispatch({
          type: "SET_EXPENSES",
          expenses: normalisedExpenseArray,
          latestExpenseDate,
        });
      })
      .catch((err) => {
        if (err.name !== "AbortError") console.error(err);
      });

    return () => controller.abort();
  }, [
    count,
    friendId,
    page,
    userAccounts.splitsmart.id,
    currencyDecimals,
    namesById,
  ]);

  // Effect: scan Toshl for existing entries covering all expenses on the current page,
  // stepping backwards in 100-day windows until the earliest expense date is covered.
  useEffect(() => {
    if (!latestExpenseDate || !selectedTag || expensesRef.current.length === 0) {
      return;
    }

    const controller = new AbortController();
    const toshlAPIKey = localStorage.getItem("toshlAPIKey");
    const earliestExpenseDate = expensesRef.current.reduce(
      (prev, current) => (prev.date < current.date ? prev : current)
    ).date;

    dispatch({ type: "TOSHL_CHECK_STARTED" });

    async function fetchToshlEntries() {
      const endDate = format(new Date(latestExpenseDate!), "yyyy-MM-dd");
      let windowEnd = endDate;
      let allEntries: ToshlExpense[] = [];

      while (true) {
        const windowStart = format(subDays(new Date(windowEnd), 100), "yyyy-MM-dd");

        const res = await fetch(
          `/api/toshl/entries?type=expense&tags=${selectedTag!.id}&from=${windowStart}&to=${windowEnd}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${toshlAPIKey}`,
            },
            signal: controller.signal,
          }
        );

        const data = await res.json();

        // Guard: discard results if this effect was cleaned up while the fetch was in flight
        if (controller.signal.aborted) return;

        allEntries = [...allEntries, ...(data as ToshlExpense[])];
        dispatch({
          type: "TOSHL_WINDOW_SCANNING",
          range: { from: windowStart, to: endDate },
          entries: allEntries,
        });

        // Stop once the window covers the earliest expense on this page
        if (windowStart <= earliestExpenseDate) break;

        // Step the window back one day before the current start
        windowEnd = format(subDays(new Date(windowStart), 1), "yyyy-MM-dd");
      }

      dispatch({ type: "TOSHL_CHECK_COMPLETE" });
    }

    fetchToshlEntries().catch((err) => {
      if (err.name !== "AbortError") {
        console.error("Toshl fetch error:", err);
      }
    });

    return () => controller.abort();
  }, [selectedTag, latestExpenseDate]);

  const checkIfExpenseExistsOnToshl = useCallback(
    (expense: Expense | null) => {
      if (!existingEntriesOnToshl || !expense) return false;
      // Entries synced before the port to SplitSmart carry a Splitwise
      // integer here, not a ULID, so both are worth checking. Without the
      // second test every one of those would look unsynced and be re-added.
      const seen = new Set(
        existingEntriesOnToshl.map((e) => `${e.extra.expense_id}`)
      );
      return (
        seen.has(expense.id) ||
        (expense.splitwiseId !== null && seen.has(`${expense.splitwiseId}`))
      );
    },
    [existingEntriesOnToshl]
  );

  return (
    <Container component="main" sx={{ mt: 8, mb: 2 }} maxWidth="sm">
      {friend ? (
        <Box>
          <Typography variant="h2" component="h1">
            {friendName(friend)}
          </Typography>
          <Typography variant="h5" component="h2" gutterBottom>
            {friend.balances.length > 0 && (
              <Box
                component="span"
                sx={{
                  color: "text.secondary",
                  marginLeft: "0.5rem",
                }}>
                (
                {friend.balances
                  .map(
                    (balance) =>
                      `${formatMinorAmount(
                        balance.amountMinor,
                        decimalsFor(balance.currencyCode, currencyDecimals)
                      )} ${balance.currencyCode}`
                  )
                  .join(", ")}
                )
              </Box>
            )}
          </Typography>
          <hr />
          {toshlCheckStatus !== "idle" && toshlCheckRange && (
            <Typography
              variant="caption"
              sx={{ color: toshlCheckStatus === "complete" ? "success.main" : "text.secondary" }}>
              {toshlCheckStatus === "checking"
                ? `Checking Toshl: ${toshlCheckRange.from} – ${toshlCheckRange.to}...`
                : `Toshl check complete: ${toshlCheckRange.from} – ${toshlCheckRange.to} (${formatNumber(existingEntriesOnToshl.length)} entries found)`}
            </Typography>
          )}
          <Stack
            justifyContent={"space-between"}
            direction={"row"}
            sx={{
              my: 2,
            }}>
            <Typography variant="h6" component="h2" gutterBottom>
              Page: {formatNumber(page + 1)}
            </Typography>

            <FormControlLabel
              control={
                <Switch
                  value={showInvolved}
                  onChange={(e) => {
                    dispatch({ type: "SET_SHOW_INVOLVED", show: e.target.checked });
                  }}
                  defaultChecked
                />
              }
              label="Only show expenses I have a share in"
            />
          </Stack>

          {activeList.map((expense) => (
            <ExpenseListItem
              key={expense.description + expense.date}
              expense={expense}
              selectExpense={() => {
                dispatch({ type: "SELECT_EXPENSE", expense });
              }}
              toshlExists={checkIfExpenseExistsOnToshl(expense)}
            />
          ))}

          <Box
            sx={{
              mt: 5,
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
            }}>
            <Button
              variant="contained"
              color="primary"
              onClick={() => dispatch({ type: "SET_PAGE", page: page - 1 })}
              disabled={page === 0 || toshlCheckStatus === "checking"}>
              Previous
            </Button>
            <Button
              variant="contained"
              color="primary"
              onClick={() => dispatch({ type: "SET_PAGE", page: page + 1 })}
              disabled={toshlCheckStatus === "checking"}>
              Next
            </Button>
          </Box>
        </Box>
      ) : (
        <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}>
          <CircularProgress />
        </Box>
      )}
      <Modal open={!!selectedExpense}>
        <AddExpenseForm
          expense={selectedExpense}
          toshlExists={checkIfExpenseExistsOnToshl(selectedExpense)}
          closeModal={() => dispatch({ type: "DESELECT_EXPENSE" })}
          previousExpense={() => dispatch({ type: "PREVIOUS_EXPENSE" })}
          nextExpense={() => dispatch({ type: "NEXT_EXPENSE" })}
          hasNext={selectedIdx !== -1 && selectedIdx < activeList.length - 1}
          hasPrevious={selectedIdx > 0}
        />
      </Modal>
    </Container>
  );
}
