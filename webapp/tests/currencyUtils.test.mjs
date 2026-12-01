import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transform } from "esbuild";

const source = await readFile(new URL("../src/components/bulkAdd/currencyUtils.ts", import.meta.url), "utf8");
const { code } = await transform(source, { loader: "ts", format: "esm" });
const { fetchRatesToUSD, formatTotalUSD, amountsMatch } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);

test("mixed-currency review converts VND and never totals an unpriced currency", async (t) => {
  const totals = new Map([["SGD", 2000.00], ["JPY", 80000], ["USD", 500.00], ["MYR", 640.00], ["VND", 14000000]]);
  const quotes = { SGD: 1.29, JPY: 159, MYR: 4.1 };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([
    ...Object.entries(quotes).map(([quote, rate]) => ({ base: "USD", quote, rate })),
    { base: "USD", quote: "VND", rate: 0 },
    { base: "EUR", quote: "VND", rate: 25000 },
  ]));
  const currencies = [...totals.keys()];
  const partial = await fetchRatesToUSD(currencies);
  assert.equal(partial.has("VND"), false);
  assert.match(formatTotalUSD(totals, partial), /Unavailable.*VND/);
  assert.equal(formatTotalUSD(new Map([["USD", 500.00]]), partial), "$500.00");

  quotes.VND = 25840;
  const complete = await fetchRatesToUSD(currencies);
  assert.equal(fetch.mock.callCount(), 2);
  const expected = 2000.00 / 1.29 + 80000 / 159 + 500.00 + 640.00 / 4.1 + 14000000 / 25840;
  assert.equal(formatTotalUSD(totals, complete), "$" + expected.toFixed(2));
});

test("provider errors leave absent rates retryable", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  assert.equal((await fetchRatesToUSD(["EUR"])).has("EUR"), false);
  fetch.mock.mockImplementation(async () => Response.json([], { status: 503 }));
  assert.equal((await fetchRatesToUSD(["EUR"])).has("EUR"), false);
  fetch.mock.mockImplementation(async () => Response.json([{ base: "USD", quote: "EUR", rate: 0.8 }]));
  assert.equal((await fetchRatesToUSD(["eur"])).get("EUR"), 1.25);
});

test("duplicate comparisons require both quotes only when currencies differ", () => {
  assert.equal(amountsMatch(100, "vnd", -100, "VND", new Map()), true);
  assert.equal(amountsMatch(100, "USD", 100, "VND", new Map()), false);
  assert.equal(amountsMatch(2, "USD", 50000, "VND", new Map([["VND", 1 / 25000]])), true);
});
