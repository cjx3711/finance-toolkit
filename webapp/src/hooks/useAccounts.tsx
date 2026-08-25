import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  fetchCurrencyDecimals,
  type CurrencyDecimals,
} from "../currencyMinor";

/**
 * The Splitwise-era key. Read once so an existing install does not look
 * broken, then dropped: the value is a Splitwise token that SplitSmart will
 * not accept, so the right outcome is the empty "add a token" state rather
 * than a dead credential that fails on every call.
 */
const LEGACY_API_KEY = "splitwiseAPIKey";

function migrateLegacyApiKey() {
  if (localStorage.getItem(LEGACY_API_KEY) !== null) {
    localStorage.removeItem(LEGACY_API_KEY);
  }
}

// Define the shape of your context state
type UserAccounts = {
  splitsmart: {
    id: string;
    email: string;
  };
  toshl: {
    id: number;
    email: string;
  };
};

export type ToshlCategory = {
  // Should only contain non deleted categories and expense categories
  id: string;
  name: string;
  entries: number;
};

export type ToshlTag = {
  // Should only contain non deleted tags and expense categories
  id: string;
  category_id: string;
  name: string;
  entries: number;
};

export type ToshlExpense = {
  id: string;
  amount: number;
  currency: {
    code: string;
    rate: number;
    main_rate: number;
    fixed: boolean;
  };
  date: string;
  desc: string;
  account: string;
  category: string;
  tags: string[];
  created: string;
  modified: string;
  completed: boolean;
  deleted: boolean;
  extra: {
    /** A SplitSmart ULID, or a Splitwise integer on entries synced before the port. */
    expense_id?: string | number;
    friends?: string[];
  };
};

export enum AccountState {
  UNSET,
  LOADING,
  SET,
  INVALID,
}

type UserAccountsContextType = {
  userAccounts: UserAccounts;
  accountState: AccountState;
  loadUserAccounts: () => Promise<boolean>;
  setSelectedTag(id: string): void;
  selectedTag: ToshlTag | undefined;
  setBulkAddTag(id: string): void;
  bulkAddTag: ToshlTag | undefined;
  totalTags: number;
  totalCategories: number;
  categories: ToshlCategory[];
  allTags: ToshlTag[];
  /** SplitSmart currency code -> decimal_places. See currencyMinor.ts. */
  currencyDecimals: CurrencyDecimals;
};

// Create the context
const UserAccountsContext = createContext<UserAccountsContextType | undefined>(
  undefined
);

// Create a provider component
export const UserAccountsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [userAccounts, setUserAccounts] = useState<UserAccounts>({
    splitsmart: {
      id: "",
      email: "",
    },
    toshl: {
      id: 0,
      email: "",
    },
  });

  const [categories, setCategories] = useState<ToshlCategory[]>([]);
  const [tags, setTags] = useState<ToshlTag[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<string>(
    localStorage.getItem("selectedTag") || ""
  );
  const [bulkAddTagId, setBulkAddTagId] = useState<string>(
    localStorage.getItem("bulkAddTag") || ""
  );

  const [currencyDecimals, setCurrencyDecimals] = useState<CurrencyDecimals>(
    new Map()
  );

  const [accountState, setAccountState] = useState<AccountState>(
    AccountState.UNSET
  );

  const loadUserAccounts = useCallback(async (): Promise<boolean> => {
    migrateLegacyApiKey();
    const splitsmartAPIKey = localStorage.getItem("splitsmartAPIKey");
    const toshlAPIKey = localStorage.getItem("toshlAPIKey");

    if (splitsmartAPIKey && toshlAPIKey) {
      setAccountState(AccountState.LOADING);

      const fetchSplitSmartUser = fetch(`/api/splitsmart/auth/me`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${splitsmartAPIKey}`,
        },
      }).then((response) => response.json());

      const fetchToshlUser = fetch(`/api/toshl/me`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${toshlAPIKey}`,
        },
      }).then((response) => response.json());

      const fetchToshlCategories = fetch(`/api/toshl/categories?per_page=500`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${toshlAPIKey}`,
        },
      }).then((response) => response.json());

      const fetchToshlTags = fetch(`/api/toshl/tags?per_page=500`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${toshlAPIKey}`,
        },
      }).then((response) => response.json());

      try {
        const [splitsmartUser, toshlUser, toshlCategories, toshlTags] =
          await Promise.all([
            fetchSplitSmartUser,
            fetchToshlUser,
            fetchToshlCategories,
            fetchToshlTags,
          ]);

        // Check if these are valid
        if (
          !splitsmartUser?.user?.id ||
          !splitsmartUser?.user?.email ||
          !toshlUser?.id ||
          !toshlUser?.email
        ) {
          setAccountState(AccountState.INVALID);
          return false;
        }

        setUserAccounts((prev) => ({
          ...prev,
          splitsmart: {
            id: splitsmartUser.user.id,
            email: splitsmartUser.user.email,
          },
          toshl: {
            id: toshlUser.id,
            email: toshlUser.email,
          },
        }));

        const filteredCategories: ToshlCategory[] = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        toshlCategories.forEach((c: any) => {
          if (!c?.deleted && c?.type === "expense") {
            filteredCategories.push({
              id: c?.id,
              name: c?.name,
              entries: c?.counts?.entries,
            });
          }
        });
        setCategories(filteredCategories);

        const filteredTags: ToshlTag[] = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        toshlTags.forEach((t: any) => {
          if (!t?.deleted && t?.type === "expense") {
            filteredTags.push({
              id: t?.id,
              category_id: t?.category,
              name: t?.name,
              entries: t?.counts?.entries,
            });
          }
        });
        setTags(filteredTags);

        // Money is minor units, so the decimal places are not optional detail.
        // Fetched after the credential check so an invalid token fails fast.
        setCurrencyDecimals(await fetchCurrencyDecimals(splitsmartAPIKey));
      } catch (e) {
        console.error(e);
        setAccountState(AccountState.INVALID);
        return false;
      }

      setAccountState(AccountState.SET);
      return true;
    }
    return false;
  }, []);

  const totalTags = useMemo(() => {
    return tags.length;
  }, [tags]);

  const totalCategories = useMemo(() => {
    return categories.length;
  }, [categories]);

  const cats = useMemo(() => {
    const cat = categories;
    // Sort by entries
    cat.sort((a, b) => b.entries - a.entries);
    return cat;
  }, [categories]);

  const setSelectedTag = useCallback(
    (id: string) => {
      const tag = tags.find((t) => t.id === id);
      if (!tag) return;
      setSelectedTagId(id);
      localStorage.setItem("selectedTag", id);
    },
    [tags]
  );

  const setBulkAddTag = useCallback(
    (id: string) => {
      const tag = tags.find((t) => t.id === id);
      if (!tag) return;
      setBulkAddTagId(id);
      localStorage.setItem("bulkAddTag", id);
    },
    [tags]
  );

  const selectedTag = useMemo(() => {
    return tags.find((t) => t.id === selectedTagId);
  }, [tags, selectedTagId]);

  const bulkAddTag = useMemo(() => {
    return tags.find((t) => t.id === bulkAddTagId);
  }, [tags, bulkAddTagId]);

  const allTags = useMemo(() => {
    return tags;
  }, [tags]);

  const value = {
    userAccounts,
    loadUserAccounts,
    accountState,
    totalTags,
    totalCategories,
    categories: cats,
    setSelectedTag,
    selectedTag,
    setBulkAddTag,
    bulkAddTag,
    allTags,
    currencyDecimals,
  };

  return (
    <UserAccountsContext.Provider value={value}>
      {children}
    </UserAccountsContext.Provider>
  );
};

// Create a custom hook to use the context
export const useUserAccounts = () => {
  const context = useContext(UserAccountsContext);
  if (context === undefined) {
    throw new Error(
      "useUserAccounts must be used within a UserAccountsProvider"
    );
  }
  return context;
};
