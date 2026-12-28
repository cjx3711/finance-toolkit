import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const directory = await mkdtemp(join(tmpdir(), "finance-toolkit-tests-"));
after(() => rm(directory, { recursive: true, force: true }));
const outfile = join(directory, "combined.mjs");
await build({
  stdin: {
    contents: `export * from './src/components/combinedAdd/combinedAddReducer'; export * from './src/components/combinedAdd/combinedDrafts'; export * from './src/components/combinedAdd/combinedAddTypes'; export * from './src/components/splitsmartBulkAdd/split';`,
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
});
const {
  combinedAddReducer: reduce,
  initialState,
  newDraft,
  newExpense,
  expenseBuffer,
  serializeDrafts,
  deserializeDrafts,
  parseCsvToCombinedRows,
  combinedRowsToCsv,
  computeSplitShares,
  expensePath,
  splitFriends,
  splitPayer,
  toExpenseBody,
  validSplit,
  withSplitFriends,
} = await import(pathToFileURL(outfile).href);
const csv =
  "date,description,amount,currency,category,tags,ss_category\n2026-09-26,MyBasket,19.25,USD,Consumables,Groceries,Groceries";
function row(overrides = {}) {
  return {
    ...parseCsvToCombinedRows(
      csv,
      [{ id: "c1", name: "Consumables" }],
      [{ id: "t1", name: "Groceries" }],
      [{ id: 1, name: "Groceries" }],
    ).rows[0],
    ...overrides,
  };
}
function state(rows) {
  return {
    ...initialState,
    activeStep: 1,
    rows,
    selectedIds: new Set(rows.map((r) => r._id)),
  };
}
function roundTrip(value) {
  const draft = newDraft(value, "Japan trip");
  return deserializeDrafts(
    serializeDrafts({ version: 1, activeId: draft.id, drafts: [draft] }),
  ).drafts[0].state;
}

test("enabling SplitSmart copies the nearest earlier shared friend, skipping gaps", () => {
  const first = row({
    friendId: "alice",
    friendDisplay: "Alice",
    splitsmartEnabled: true,
  });
  const second = row({
    friendId: "ling",
    friendDisplay: "Ling",
    splitsmartEnabled: true,
  });
  const target = row();
  const next = reduce(state([first, second, row(), target]), {
    type: "TOGGLE_SPLITSMART",
    id: target._id,
  });
  assert.equal(next.rows[3].friendId, "ling");
  assert.equal(next.rows[3].friendDisplay, "Ling");
  assert.equal(next.rows[3].splitsmartEnabled, true);
});
test("an existing friend is retained and later rows never fill earlier rows", () => {
  const first = row();
  const second = row({
    friendId: "ling",
    friendDisplay: "Ling",
    splitsmartEnabled: true,
  });
  assert.equal(
    reduce(state([first, second]), { type: "TOGGLE_SPLITSMART", id: first._id })
      .rows[0].friendId,
    null,
  );
  const third = row({ friendId: "alice", friendDisplay: "Alice" });
  assert.equal(
    reduce(state([second, third]), { type: "TOGGLE_SPLITSMART", id: third._id })
      .rows[1].friendId,
    "alice",
  );
});
test("excluded rows cannot be enabled and bulk enabling also fills friends", () => {
  const first = row({
    friendId: "ling",
    friendDisplay: "Ling",
    splitsmartEnabled: true,
  });
  const second = row();
  const previous = state([first, second]);
  assert.equal(
    reduce(
      { ...previous, selectedIds: new Set() },
      { type: "TOGGLE_SPLITSMART", id: second._id },
    ).rows[1].splitsmartEnabled,
    false,
  );
  assert.equal(
    reduce(reduce(previous, {type:"SELECT_ALL"}), { type: "APPLY_BULK_EDIT", changes: { splitsmartEnabled: true } }).rows[1]
      .friendId,
    "ling",
  );
});
test("select matches replaces or adds to selection without changing inclusion or sharing", () => {
  const first = row({ splitsmartEnabled: true });
  const second = row();
  const only = reduce(state([first, second]), {
    type: "SELECT_MATCHING",
    ids: [second._id],
    mode: "only",
  });
  assert.deepEqual([...only.bulkIds], [second._id]);
  assert.deepEqual([...only.selectedIds], [first._id, second._id]);
  assert.equal(only.rows[0].splitsmartEnabled, true);
  const add = reduce(only, {
    type: "SELECT_MATCHING",
    ids: [first._id],
    mode: "add",
  });
  assert.equal(add.bulkIds.size, 2);
  assert.equal(add.undoStack.length, 0);
});
test("reload restores edited rows, custom shares, CSV input and selection", () => {
  const first = row({
    description: "Edited",
    amount: 88.5,
    friendId: "ling",
    friendDisplay: "Ling",
    splitType: "custom",
    customPayer: "them",
    myShares: 2,
    theirShares: 3,
    splitsmartEnabled: true,
  });
  const second = row();
  const saved = {
    ...state([first, second]),
    csvText: "partially pasted CSV",
    selectedIds: new Set([first._id]),
    activeStep: 2,
    isLoadingDuplicates: true,
    duplicateCheckComplete: true,
  };
  const restored = roundTrip(saved);
  assert.deepEqual(restored.rows, saved.rows);
  assert.equal(restored.csvText, saved.csvText);
  assert.deepEqual(restored.selectedIds, saved.selectedIds);
  assert.equal(restored.activeStep, 1);
  assert.equal(restored.isLoadingDuplicates, false);
  assert.equal(restored.duplicateCheckComplete, false);
});
test("invalid CSV never erases a draft", () => {
  const previous = state([row()]);
  const next = reduce(previous, {
    type: "PARSE_CSV",
    rows: [],
    errors: ["Invalid CSV"],
  });
  assert.deepEqual(next.rows, previous.rows);
  assert.deepEqual(next.selectedIds, previous.selectedIds);
});
test("append after reload uses unique IDs and keeps edits and selection", () => {
  const first = row({ description: "Edited" });
  const restored = roundTrip({ ...state([first]), selectedIds: new Set() });
  const imported = row();
  const next = reduce(restored, {
    type: "IMPORT_ROWS",
    mode: "add",
    rows: [imported],
  });
  assert.equal(next.rows[0].description, "Edited");
  assert.notEqual(first._id, imported._id);
  assert.deepEqual([...next.selectedIds], [imported._id]);
});
test("replacement resets stale checks and selections", () => {
  const previous = state([row()]);
  const replacement = row();
  const next = reduce(
    { ...previous, duplicateCheckComplete: true },
    { type: "IMPORT_ROWS", mode: "replace", rows: [replacement] },
  );
  assert.deepEqual(next.rows, [replacement]);
  assert.equal(next.duplicateCheckComplete, false);
  assert.deepEqual([...next.selectedIds], [replacement._id]);
});
test("multiple named drafts and the active draft survive storage", () => {
  const first = newDraft(state([row()]), "Trip");
  const second = newDraft(
    { ...initialState, csvText: "unparsed text" },
    "Home",
  );
  const restored = deserializeDrafts(
    serializeDrafts({
      version: 1,
      activeId: second.id,
      drafts: [first, second],
    }),
  );
  assert.equal(restored.activeId, second.id);
  assert.deepEqual(
    restored.drafts.map((d) => d.name),
    ["Trip", "Home"],
  );
  assert.equal(restored.drafts[1].state.csvText, "unparsed text");
});
test("corrupt, incompatible and duplicate-ID drafts are rejected", () => {
  assert.throws(() => deserializeDrafts("not json"));
  assert.throws(() => deserializeDrafts('{"version":2,"drafts":[]}'));
  const duplicate = row();
  assert.throws(() => roundTrip(state([duplicate, duplicate])));
  assert.throws(() => roundTrip(state([{ ...row(), tags: null }])));
});
test("an interrupted submission restores its receipt and cannot be edited or resent", () => {
  const original = row();
  const submission = {
    status: "running",
    ssCreated: 1,
    toshlCreated: 0,
    failed: 0,
    current: 0,
    total: 1,
  };
  const restored = roundTrip({
    ...state([original]),
    duplicateCheckedIds: new Set([original._id]),
    submission,
  });
  assert.equal(restored.activeStep, 3);
  assert.deepEqual(restored.submission, submission);
  assert.equal(restored.duplicateCheckedIds.has(original._id), true);
  assert.equal(reduce(restored, { type: "SET_STEP", step: 1 }), restored);
  assert.equal(
    reduce(restored, {
      type: "UPDATE_DESCRIPTION",
      id: original._id,
      description: "Again",
    }),
    restored,
  );
});

test("unfinished description and amount dialogs survive closing the page", () => {
  const original = row();
  for (const editorBuffer of [
    { kind: "description", id: original._id, value: "not yet saved" },
    { kind: "amount", id: original._id, amount: "25.", currency: "JPY" },
  ]) {
    const restored = roundTrip({ ...state([original]), editorBuffer });
    assert.deepEqual(restored.editorBuffer, editorBuffer);
    assert.deepEqual(restored.rows, [original]);
  }
});

test("non-finite input cannot corrupt the stored draft collection", () => {
  const parsed = parseCsvToCombinedRows(
    csv.replace("19.25", "Infinity"),
    [],
    [],
    [],
  );
  assert.equal(parsed.rows.length, 0);
  assert.equal(parsed.errors.length, 1);
  const original = row();
  const previous = state([original]);
  assert.equal(
    reduce(previous, {
      type: "SET_ROW_CUSTOM_SHARES",
      id: original._id,
      friendId: null,
      shares: Infinity,
    }),
    previous,
  );
});

test("CSV batches sort stably by date and append after existing expenses", () => {
  const parsed = parseCsvToCombinedRows(
    csv +
      "\n2026-01-01,Earlier,1,USD,Consumables,,\n2026-09-26,Same day,2,USD,Consumables,,",
    [],
    [],
    [],
  );
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(
    parsed.rows.map((r) => r.description),
    ["Earlier", "MyBasket", "Same day"],
  );
  const original = row({ date: "2026-12-01" });
  const next = reduce(
    { ...state([original]), selectedIds: new Set() },
    {
      type: "IMPORT_ROWS",
      mode: "add",
      rows: parsed.rows,
    },
  );
  assert.deepEqual(
    next.rows.map((r) => r.description),
    ["MyBasket", "Earlier", "MyBasket", "Same day"],
  );
  assert.equal(next.selectedIds.has(original._id), false);
});

test("CSV editing round-trips quoted text, category IDs and SplitSmart settings", () => {
  const original = row({
    description: 'Dinner, "friends"\nSecond line',
    ssCategoryDisplay: "Food › Groceries",
    splitsmartEnabled: true,
    friendId: "alice",
    friendDisplay: "Alice",
    splitType: "custom",
    customPayer: "them",
    myShares: 2,
    theirShares: 3,
  });
  const text = combinedRowsToCsv([original], true);
  const parsed = parseCsvToCombinedRows(text, [], [], [], [original]);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows, [original]);
  const edited = parseCsvToCombinedRows(
    text.replace("19.25", "27.5"),
    [],
    [],
    [],
    [original],
  );
  assert.equal(edited.rows[0].amount, 27.5);
  assert.equal(edited.rows[0]._id, original._id);
  assert.equal(edited.rows[0].friendId, "alice");
});

test("CSV save keeps exclusions, selects new rows, removes absent rows and clears duplicate checks", () => {
  const first = row();
  const removed = row();
  const added = row({ date: "2020-01-01" });
  const next = reduce(
    {
      ...state([first, removed]),
      selectedIds: new Set([removed._id]),
      duplicateCheckComplete: true,
      duplicateCheckedIds: new Set([removed._id]),
      toshlDuplicateMatches: new Map([[removed._id, []]]),
    },
    { type: "APPLY_CSV_EDIT", rows: [first, added] },
  );
  assert.deepEqual(next.rows, [first, added]);
  assert.deepEqual([...next.selectedIds], [added._id]);
  assert.equal(next.duplicateCheckComplete, false);
  assert.equal(next.toshlDuplicateMatches.size, 0);
  assert.equal(next.duplicateCheckedIds.size, 0);
  assert.deepEqual(roundTrip(next).rows, next.rows);
});

test("CSV editing rejects invalid and repeated IDs, bad dates, amounts and malformed quotes", () => {
  const original = row();
  const text = combinedRowsToCsv([original], true);
  const invalid = [
    text.replace(original._id, "unknown"),
    text + "\n" + text.split("\n")[1],
    text.replace("2026-09-26", "2026-02-30"),
    text.replace("19.25", "19.25oops"),
    text.replace("MyBasket", '"unclosed'),
    text.replace(",row_id", ""),
  ];
  for (const value of invalid) {
    assert.ok(
      parseCsvToCombinedRows(value, [], [], [], [original]).errors.length > 0,
      value,
    );
  }
});

test("unfinished CSV edits survive reload and a header-only edit removes all rows", () => {
  const original = row();
  const editorBuffer = { kind: "csv", value: 'unfinished "CSV' };
  assert.deepEqual(
    roundTrip({ ...state([original]), editorBuffer }).editorBuffer,
    editorBuffer,
  );
  const parsed = parseCsvToCombinedRows(
    combinedRowsToCsv([], true),
    [],
    [],
    [],
    [original],
  );
  assert.deepEqual(parsed, { rows: [], errors: [] });
});

test("removing a row cleans selection and stale checks and persists even for the last row", () => {
  const original = row({ splitsmartEnabled: true });
  const next = reduce(
    {
      ...state([original]),
      duplicateCheckedIds: new Set([original._id]),
      ssDuplicateMatches: new Map([[original._id, []]]),
      duplicateCheckComplete: true,
    },
    { type: "REMOVE_ROW", id: original._id },
  );
  assert.equal(next.rows.length, 0);
  assert.equal(next.selectedIds.size, 0);
  assert.equal(next.duplicateCheckedIds.size, 0);
  assert.equal(next.ssDuplicateMatches.size, 0);
  assert.deepEqual(roundTrip(next).rows, []);
});

test("undo and redo restore removed rows, selections, order and SplitSmart settings across reload", () => {
  const first = row({
    friendId: "alice",
    friendDisplay: "Alice",
    splitsmartEnabled: true,
    splitType: "custom",
    myShares: 2,
    theirShares: 3,
  });
  const second = row();
  const original = {
    ...state([first, second]),
    selectedIds: new Set([first._id]),
    duplicateCheckComplete: true,
  };
  const removed = reduce(original, { type: "REMOVE_ROW", id: first._id });
  const undone = reduce(roundTrip(removed), { type: "UNDO" });
  assert.deepEqual(undone.rows, original.rows);
  assert.deepEqual(undone.selectedIds, original.selectedIds);
  assert.equal(undone.duplicateCheckComplete, false);
  const redone = reduce(roundTrip(undone), { type: "REDO" });
  assert.deepEqual(redone.rows, [second]);
  assert.equal(redone.selectedIds.size, 0);
});

test("history supports multiple edits, CSV saves and selections; new edits clear redo", () => {
  const original = row();
  let next = state([original]);
  next = reduce(next, {
    type: "UPDATE_DESCRIPTION",
    id: original._id,
    description: "Edited",
  });
  next = reduce(next, {
    type: "APPLY_CSV_EDIT",
    rows: [{ ...next.rows[0], amount: 55 }],
  });
  next = reduce(next, { type: "SET_INCLUDED", ids: [original._id], included: false });
  next = reduce(next, { type: "UNDO" });
  assert.equal(next.selectedIds.has(original._id), true);
  next = reduce(next, { type: "UNDO" });
  assert.equal(next.rows[0].amount, original.amount);
  assert.equal(next.rows[0].description, "Edited");
  next = reduce(next, { type: "UNDO" });
  assert.deepEqual(next.rows, [original]);
  assert.equal(next.redoStack.length, 3);
  next = reduce(next, { type: "SELECT_ALL" });
  assert.equal(next.redoStack.length, 3, "no-op keeps redo");
  next = reduce(next, {
    type: "UPDATE_DESCRIPTION",
    id: original._id,
    description: "Different",
  });
  assert.equal(next.redoStack.length, 0);
  assert.equal(reduce(next, { type: "REDO" }), next);
});

test("history is bounded, supports old drafts, stays separate and cannot undo submissions", () => {
  const original = row();
  let next = state([original]);
  for (let i = 0; i < 60; i++)
    next = reduce(next, {
      type: "UPDATE_AMOUNT",
      id: original._id,
      amount: i + 1,
      currency: "USD",
    });
  assert.equal(next.undoStack.length, 50);
  assert.equal(roundTrip(next).undoStack.length, 50);
  const { undoStack, redoStack, ...legacy } = next;
  assert.equal(roundTrip(legacy).undoStack.length, 0);
  const a = newDraft(next, "A");
  const b = newDraft(state([row()]), "B");
  const restored = deserializeDrafts(
    serializeDrafts({ version: 1, activeId: a.id, drafts: [a, b] }),
  );
  assert.equal(restored.drafts[0].state.undoStack.length, 50);
  assert.equal(restored.drafts[1].state.undoStack.length, 0);
  const receipt = reduce(next, {
    type: "SET_SUBMISSION",
    submission: {
      status: "running",
      ssCreated: 0,
      toshlCreated: 0,
      failed: 0,
      current: 0,
      total: 1,
    },
  });
  assert.equal(receipt.undoStack.length, 0);
  assert.equal(reduce(receipt, { type: "UNDO" }), receipt);
  assert.equal(reduce(receipt, { type: "REDO" }), receipt);
});

const alex = { id: "alex", label: "Alex" };
const maya = { id: "maya", label: "Maya" };

test("one expense includes every participant, with one payer and exact weighted amounts", () => {
  const expense = withSplitFriends(row({ amount: 84, splitType: "custom" }), [alex, maya]);
  const id = expense._id;
  const paid = reduce(state([expense]), { type: "SET_ROW_PAYER", id, payerId: maya.id });
  const edited = reduce(paid, {
    type: "SET_ROW_CUSTOM_SHARES", id, friendId: alex.id, shares: 2,
  });
  const shares = computeSplitShares(edited.rows[0], 2);
  assert.equal(expensePath(shares), "/api/splitsmart/expenses");
  const body = toExpenseBody({ ...expense, categoryId: 1 }, shares, "me");
  assert.equal(body.splitType, "exact");
  assert.equal(body.costMinor, 8400);
  assert.deepEqual(body.participants, [
    { userId: "me", paidMinor: 0, input: 2100 },
    { userId: "alex", paidMinor: 0, input: 4200 },
    { userId: "maya", paidMinor: 8400, input: 2100 },
  ]);
});

test("equal and fractional splits balance to the last unit for JPY, USD and KWD", () => {
  for (const [amount, decimals, cost] of [[101, 0, 101], [10.01, 2, 1001], [1.005, 3, 1005]]) {
    for (const splitType of ["i_paid_50_50", "they_paid_50_50", "they_owe_me_all", "i_owe_them_all", "custom"]) {
      const expense = withSplitFriends(row({ amount, splitType, myShares: 0.5 }), [alex, maya]);
      const shares = computeSplitShares(expense, decimals);
      const { participants } = toExpenseBody(expense, shares, "me");
      for (const key of ["paidMinor", "input"]) {
        assert.ok(participants.every((p) => Number.isInteger(p[key]) && p[key] >= 0));
        assert.equal(participants.reduce((n, p) => n + p[key], 0), cost);
      }
      if (splitType === "they_owe_me_all") assert.equal(shares.meOwedMinor, 0);
      if (splitType === "i_owe_them_all") assert.equal(shares.meOwedMinor, cost);
      if (splitType === "custom") assert.equal(shares.meOwedMinor, Math.round(cost / 5));
      if (splitType.endsWith("50_50")) {
        const amounts = participants.map((p) => p.input);
        assert.ok(Math.max(...amounts) - Math.min(...amounts) <= 1);
      }
    }
  }
});

test("a single friend keeps the old endpoint and odd-unit rounding", () => {
  const expense = row({ friendId: "alex", friendDisplay: "Alex", amount: 101 });
  const equal = computeSplitShares(expense, 0);
  assert.equal(expensePath(equal), "/api/splitsmart/friends/alex/expenses");
  assert.equal(equal.meOwedMinor, 50);
  assert.equal(equal.friends[0].owedMinor, 51);
  const custom = computeSplitShares({ ...expense, splitType: "custom", customPayer: "them" }, 0);
  assert.equal(custom.meOwedMinor, 51);
  assert.equal(custom.friends[0].owedMinor, 50);
  assert.equal(custom.friends[0].paidMinor, 101);
});

test("shares and payer follow friend IDs across reordering, removal, reload, CSV edits and undo", () => {
  const original = row({
    splitsmartEnabled: true, friendId: "alex", friendDisplay: "Alex",
    splitType: "custom", customPayer: "them", theirShares: 2,
    additionalFriends: [{ ...maya, shares: 3 }], friendPayerId: "maya",
  });
  const edited = parseCsvToCombinedRows(combinedRowsToCsv([original], true), [], [], [], [original]);
  assert.deepEqual(edited.rows, [original]);
  const reordered = withSplitFriends(original, [maya, alex]);
  assert.deepEqual(splitFriends(reordered).map((f) => f.shares), [3, 2]);
  assert.equal(splitPayer(reordered), "maya");
  const removed = reduce(state([original]), { type: "SET_ROW_FRIENDS", id: original._id, friends: [alex] });
  assert.equal(splitPayer(removed.rows[0]), "alex");
  assert.equal(splitFriends(removed.rows[0]).length, 1);
  const undone = reduce(roundTrip(removed), { type: "UNDO" });
  assert.deepEqual(undone.rows, [original]);
  assert.equal(splitFriends(reduce(undone, { type: "REDO" }).rows[0]).length, 1);
});

test("bulk changes only selected expenses and autofill copies all friends with fresh weights", () => {
  const first = row({ splitsmartEnabled: true, splitType: "custom" });
  const second = row();
  const bulk = reduce({ ...state([first, second]), bulkIds: new Set([first._id]) }, {
    type: "APPLY_BULK_EDIT", changes: { friends: [alex, maya] },
  });
  assert.equal(bulk.rows[1], second);
  const adjusted = reduce(bulk, {
    type: "SET_ROW_CUSTOM_SHARES", id: first._id, friendId: maya.id, shares: 4,
  });
  const enabled = reduce(state(adjusted.rows), { type: "TOGGLE_SPLITSMART", id: second._id });
  assert.deepEqual(splitFriends(enabled.rows[1]), [{ ...alex, shares: 1 }, { ...maya, shares: 1 }]);
  assert.equal(splitFriends(enabled.rows[0])[1].shares, 4);
});

test("missing or repeated friends, stale payers and all-zero shares block submission", () => {
  const expense = row({ splitType: "custom", myShares: 0 });
  assert.equal(validSplit(expense), false);
  assert.equal(validSplit(withSplitFriends(expense, [alex, alex])), false);
  const shared = withSplitFriends(expense, [alex, maya]);
  assert.equal(validSplit({ ...shared, customPayer: "them", friendPayerId: "gone" }), false);
  const zero = { ...shared, theirShares: 0, additionalFriends: [{ ...maya, shares: 0 }] };
  assert.equal(validSplit(zero), false);
  assert.equal(validSplit({ ...zero, theirShares: 1 }), true);
  assert.equal(validSplit({ ...zero, theirShares: -1, myShares: 2 }), false);
});

test("manual additions append, stay included and undo without affecting pending CSV", () => {
  const original = row();
  const initial = {
    ...state([original]),
    csvText: "pending CSV",
    selectedIds: new Set(),
    bulkIds: new Set([original._id]),
    duplicateCheckComplete: true,
    duplicateCheckedIds: new Set([original._id]),
  };
  const expense = { ...newExpense("2026-02-14"), description: 'Coffee, "cash"', amount: 8 };
  const next = reduce(initial, { type: "ADD_EXPENSE", row: expense, afterId: null, next:null });
  assert.equal(next.activeStep, 1);
  assert.deepEqual(next.rows, [original, expense]);
  assert.deepEqual([...next.selectedIds], [expense._id]);
  assert.equal(next.bulkIds.size, 0);
  assert.equal(next.csvText, initial.csvText);
  assert.equal(next.duplicateCheckComplete, false);
  assert.equal(next.duplicateCheckedIds.size, 0);
  const restored = roundTrip(next);
  assert.equal(restored.bulkIds.size, 0);
  assert.deepEqual(restored.selectedIds, next.selectedIds);
  const undone = reduce(restored, { type: "UNDO" });
  assert.deepEqual(undone.rows, [original]);
  assert.equal(undone.selectedIds.size, 0);
  assert.deepEqual(reduce(undone, { type: "REDO" }).rows, next.rows);
});

test("add another saves immediately, advances the insertion point and undoes one row at a time", () => {
  const [first, middle, last] = [row(),row(),row()];
  const entries = [row({date:"2027-01-01"}),row({date:"2026-01-01"})];
  const before = {...state([first,middle,last]), bulkIds:new Set([first._id, middle._id]),selectedIds:new Set([last._id])};
  const next = expenseBuffer(entries[0].date,entries[0].currency,entries[0]._id,true);
  const action = {type:"ADD_EXPENSE",row:entries[0],afterId:middle._id,next};
  const once = roundTrip(reduce(before, action));
  assert.deepEqual(once.rows,[first,middle,entries[0],last]);
  assert.deepEqual(once.editorBuffer,next);
  assert.equal(once.editorBuffer.row.description,"");
  assert.equal(once.editorBuffer.amount,"");
  assert.equal(once.editorBuffer.row.splitsmartEnabled,false);
  assert.equal(once.editorBuffer.addAnother,true);
  assert.notEqual(once.editorBuffer.row._id,entries[0]._id);
  const added = reduce(once,{type:"ADD_EXPENSE",row:entries[1],afterId:once.editorBuffer.afterId,next:null});
  assert.equal(added.editorBuffer,null);
  assert.deepEqual(added.rows, [first,middle,...entries,last]);
  assert.deepEqual(added.selectedIds, new Set([last._id,...entries.map(r=>r._id)]));
  assert.equal(added.bulkIds.size,0);
  assert.deepEqual(roundTrip(added).rows,added.rows);
  assert.deepEqual(reduce(added,{type:"UNDO"}).rows,once.rows);
  assert.deepEqual(reduce(once,{type:"UNDO"}).rows,before.rows);
  const edited = parseCsvToCombinedRows(combinedRowsToCsv(added.rows,true),[],[],[],added.rows);
  assert.deepEqual(edited.rows,added.rows);
  const sorted = reduce(added,{type:"SORT_BY_DATE"});
  assert.deepEqual(sorted.rows,[entries[1],first,middle,last,entries[0]]);
  assert.deepEqual(reduce(sorted,{type:"UNDO"}).rows,added.rows);
  const locked = reduce(added, {type:"SET_SUBMISSION", submission: {
    status:"finished", current:1, total:1, failed:0, toshlCreated:1, ssCreated:1,
  }});
  assert.equal(reduce(locked,action),locked);
});

test("deselect all and cancelling import leave inclusion and sharing untouched", () => {
  const bill = row({splitsmartEnabled:true, friendId:"alex"});
  const next = reduce(state([bill]),{type:"SELECT_ALL"});
  const closed = reduce(reduce(next,{type:"SET_STEP",step:0}),{type:"SET_STEP",step:1});
  assert.equal(closed.bulkIds.size,1);
  const cleared = reduce(closed,{type:"DESELECT_ALL"});
  assert.equal(cleared.bulkIds.size,0);
  assert.deepEqual(cleared.selectedIds,next.selectedIds);
  assert.equal(cleared.rows[0],bill);
  assert.equal(cleared.undoStack.length,0);
});

test("batch edits affect only checked rows, respect exclusions, and undo in one step", () => {
  const first = row();
  const second = row();
  const third = row({splitsmartEnabled:true, friendId:"maya"});
  const initial = state([first, second, third]);
  const selected = reduce(initial, {type:"TOGGLE_SELECT", id:third._id});
  const inverted = reduce(selected, {type:"INVERT_SELECTION"});
  const excluded = reduce(inverted, {type:"SET_INCLUDED", ids:[second._id], included:false});
  assert.deepEqual([...excluded.bulkIds], [first._id, second._id]);
  const edited = reduce(excluded, {type:"APPLY_BULK_EDIT", changes:{
    category:{id:"new", label:"Food"}, tags:[...first.tags, {toshlId:"t2", display:"Cash"}],
    friends:[alex, maya], splitType:"they_paid_50_50", splitsmartEnabled:true,
    ssCategory:{id:3, label:"Dining"},
  }});
  assert.equal(edited.bulkIds.size, 0);
  assert.equal(edited.rows[0].splitsmartEnabled, true);
  assert.equal(edited.rows[1].splitsmartEnabled, false);
  for (const expense of edited.rows.slice(0,2)) {
    assert.equal(expense.toshlCategoryId, "new");
    assert.equal(expense.ssCategoryId, 3);
    assert.equal(expense.tags.length, 2);
    assert.equal(expense.splitType, "they_paid_50_50");
    assert.equal(expense.friendId, "alex");
  }
  assert.equal(edited.rows[2], third);
  assert.deepEqual(edited.selectedIds, excluded.selectedIds);
  const confirmed = reduce(edited, {type:"SELECT_ALL_DUPLICATES"});
  assert.deepEqual([...confirmed.duplicateCheckedIds], [first._id, third._id]);
  const undo = reduce(roundTrip(edited), {type:"UNDO"});
  assert.deepEqual(undo.rows, initial.rows);
  assert.deepEqual(undo.selectedIds, excluded.selectedIds);
});

test("closing an unfinished form leaves previous additions intact and reload keeps typed details", () => {
  const anchor = row();
  const editorBuffer = expenseBuffer("2026-12-28","USD",anchor._id,true);
  editorBuffer.row = {...withSplitFriends(editorBuffer.row,[alex,maya]),splitsmartEnabled:true,splitType:"they_paid_50_50",friendPayerId:maya.id};
  editorBuffer.amount = "12.";
  const draft = {...state([anchor]),editorBuffer};
  const restored = roundTrip(draft);
  assert.deepEqual(restored.editorBuffer,editorBuffer);
  assert.deepEqual(restored.rows,[anchor]);
  const closed = reduce(restored,{type:"SET_EDITOR_BUFFER",buffer:null});
  assert.deepEqual(closed.rows,[anchor]);
  assert.equal(closed.editorBuffer,null);
  assert.throws(()=>roundTrip({...draft,editorBuffer:{...editorBuffer, afterId:"missing"}}));
  assert.throws(()=>roundTrip({...draft,editorBuffer:{...editorBuffer, addAnother:"yes"}}));
});
