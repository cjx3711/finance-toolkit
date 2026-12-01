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
    contents: `export * from './src/components/combinedAdd/combinedAddReducer'; export * from './src/components/combinedAdd/combinedDrafts'; export * from './src/components/combinedAdd/combinedAddTypes';`,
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
  serializeDrafts,
  deserializeDrafts,
  parseCsvToCombinedRows,
  combinedRowsToCsv,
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
test("unselected rows cannot be enabled and bulk enabling also fills friends", () => {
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
    reduce(previous, { type: "BULK_SET_SPLITSMART", enabled: true }).rows[1]
      .friendId,
    "ling",
  );
});
test("select matches replaces or adds to selection and respects destination invariant", () => {
  const first = row({ splitsmartEnabled: true });
  const second = row();
  const only = reduce(state([first, second]), {
    type: "SELECT_MATCHING",
    ids: [second._id],
    mode: "only",
  });
  assert.deepEqual([...only.selectedIds], [second._id]);
  assert.equal(only.rows[0].splitsmartEnabled, false);
  const add = reduce(only, {
    type: "SELECT_MATCHING",
    ids: [first._id],
    mode: "add",
  });
  assert.equal(add.selectedIds.size, 2);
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
      myShares: Infinity,
      theirShares: 1,
    }),
    previous,
  );
});

test("imports sort by date stably and appending sorts the entire draft", () => {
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
    ["Earlier", "MyBasket", "Same day", "MyBasket"],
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
  assert.deepEqual(next.rows, [added, first]);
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
  next = reduce(next, { type: "DESELECT_ALL" });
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
