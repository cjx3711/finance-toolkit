import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { outputFiles: [bundle] } = await build({
  stdin: {
    contents: `
      export * from './src/components/bulkAdd/currencyUtils';
      export * from './src/currencyMinor';
      export * from './src/formatNumber';
    `,
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
  },
  bundle: true,
  format: "esm",
  write: false,
});
const { fetchRatesToUSD, formatTotalUSD, amountsMatch, formatNumber, formatAmount, formatMinorAmount, fromMinorNumber } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.contents).toString("base64")
);

test("display numbers group four or more integer digits and retain precision", () => {
  assert.equal(formatNumber(999), "999");
  assert.equal(formatNumber(1000), "1,000");
  assert.equal(formatNumber(13_921_513), "13,921,513");
  assert.equal(formatNumber(2077.05, 2), "2,077.05");
  assert.equal(formatNumber("-1234.050"), "-1,234.050");
  assert.equal(formatNumber(0.123456), "0.123456");
  assert.equal(formatAmount(81_366, "JPY", new Map([["JPY", 0]])), "81,366");
  assert.equal(formatMinorAmount(-1_234_005, 3), "-1,234.005");
  assert.equal(fromMinorNumber(-1_234_005, 3), -1234.005);
});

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
  assert.equal(formatTotalUSD(totals, complete), new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD",
  }).format(expected));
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
