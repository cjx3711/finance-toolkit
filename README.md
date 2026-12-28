# Finance Toolkit

A webapp for getting expenses into [Toshl](https://toshl.com) with as little
manual typing as possible. Four tools:

- **Add to Toshl + SplitSmart** — enter expenses manually or import a CSV.
  Shared bills create a SplitSmart expense and a Toshl entry for your share.
- **SplitSmart to Toshl** — the original sync: walk a friend's expenses and add
  your share of each to Toshl.
- **Bulk Add to Toshl** — paste a CSV of your own expenses.
- **Bulk Add to SplitSmart** — paste a CSV of shared expenses.

Live at **[finance-toolkit.cjx3711.com](https://finance-toolkit.cjx3711.com)**.
The old `split2toshl.cjx3711.com` 301s here.

## Splitting with friends

In either SplitSmart import tool, use **Split with** during review to choose
one or more friends. The default splits the bill equally with you as payer.
Choose **Custom shares** to select the payer and change individual weights.
For example, 1, 2 and 1 split an $84 bill into $21, $42 and $21. A zero
weight excludes that person from the cost.

Each shared row creates one SplitSmart expense. The combined tool records only
your portion in Toshl and skips that entry when your portion is zero.

## Adding expenses to Toshl + SplitSmart

Choose **Add expenses** on the home page. The floating toolbar offers
**Add manually** and **Import CSV** in the same draft. Use **Add and close** to save one bill.
Check **Add another** to save each bill immediately to the draft and keep
the form open with the same date and currency. Unfinished entries survive
a reload. Closing the form leaves previously added expenses in the draft.

The switch beside each date controls inclusion. Turning it off disables
sharing for that row. Checkboxes temporarily select rows for editing.
**Deselect all** clears the checkboxes and leaves the switches alone.

With rows checked, **Add below** inserts expenses after the last checked row
in the list and starts with that row's date and currency. **Edit selected**
can change categories, add tags, and set sharing, friends and splits together.
Each manual addition or batch edit takes one **Undo**. The three-dot menu offers
more actions, including selection by category or tag, CSV editing and sorting.

## Combined import drafts

The **Add to Toshl + SplitSmart** editor automatically saves named drafts in
this browser's localStorage, including pasted CSV, row edits, inclusion switches,
SplitSmart settings, and unfinished description/amount dialogs. Reloading or
returning to the tool opens the active draft. Duplicate checks run again when
you resume editing.

Use **Drafts** to switch, **New draft** to start separately, or **Import CSV**
to add more rows. Importing into an existing draft offers add, replace, and new
draft choices; replacement retains the previous draft as a backup. Invalid
CSV and cancelling an import leave existing rows intact. **Download backup**
exports the draft collection as JSON. Storage failures are shown in the editor.

Each imported CSV batch is sorted by date and appended to the draft.
Existing rows stay in place until you choose **Sort by date**.
**Edit CSV** opens the current rows for direct editing. Keep `row_id` values
to preserve inclusion and SplitSmart settings. Leave them blank for new rows. Save validates the entire CSV before applying
changes, and unfinished CSV edits survive a reload. Each row also has a
**Remove** icon with a confirmation dialog. **Undo** and **Redo** restore review
changes, including removed rows and their settings. Each draft retains its last
50 changes across reloads; submitting clears history and locks the receipt.

The review toolbar can select matching tags, Toshl categories, or SplitSmart
categories, either on their own or added to the current selection. Enabling
SplitSmart on a row without a friend copies the nearest earlier shared row's
list of friends.

Submission progress is saved as a receipt. Submitted or interrupted drafts
cannot resend expenses; check both services before starting a new draft to
retry an interrupted submission.

## Backend

Shared expenses come from **[SplitSmart](https://github.com/cjx3711/splitsmart)**
(`splitsmart.cjx3711.com`), not Splitwise — Splitwise put its API behind a
paywall in September 2026. SplitSmart is a self-hosted replacement with a
bearer-token JSON API at `/api/v1`.

Two API keys go in Settings, both held in `localStorage` and never sent
anywhere but the two APIs:

- **SplitSmart** — mint one in SplitSmart under Settings → API tokens. Shown
  once.
- **Toshl** — from your Toshl account settings.

### Things worth knowing about the SplitSmart API

- **Money is integer minor units** paired with a currency code. The currency's
  `decimal_places` (from `GET /categories/currencies`) is the only way back to a
  decimal string: 0 for JPY/KRW/VND, 3 for KWD/BHD/OMR. Never assume 2. See
  [`webapp/src/currencyMinor.ts`](webapp/src/currencyMinor.ts).
- **Reads are snake_case, writes are camelCase.** Deliberate, on the server's
  side; mirrored rather than smoothed over in
  [`webapp/src/splitsmartApi.ts`](webapp/src/splitsmartApi.ts).
- **Ids are ULIDs**, not integers. Category ids are still Splitwise's integers,
  so category mappings carried over unchanged.
- `is_payment=1` rows are settle-ups, not spending, and are filtered out of
  everything that reaches Toshl.
- A Toshl entry links back via `extra.expense_id`. Entries synced before the
  port carry a Splitwise integer there instead of a ULID, so the
  already-in-Toshl check tests both, using the `splitwise_id` the API exposes on
  imported expenses.

## Repository structure

- `webapp/` — the application (Vite + React + TypeScript + MUI + Express)
- `old_python/` — the original 2019 CLI. Unmaintained, kept for reference; see
  its own [README](old_python/README.md).

For code quality and review criteria, see the
[Code styleguide](CODE_STYLEGUIDE.md).

## Stack

Vite + React + TypeScript + MUI + Express. Requires Node 20 or higher, and
Docker to deploy.

### Why there is an Express server

SplitSmart and Toshl both send no CORS headers, so the browser cannot call
either directly. `webapp/server.js` proxies `/api/splitsmart` and `/api/toshl`,
and in production also serves the built frontend.

## Environments

**Development** — a Vite server on 5554 and Express on 5544. Vite proxies
`/api` to 5544.

**Production** — after `yarn build`, Express serves both the proxy and `dist/`
on 5544.

## Development

```bash
cd webapp
yarn
yarn dev
```

Or separately: `yarn dev:client` and `yarn dev:server`.

Typecheck and lint:

```bash
yarn build   # runs tsc
yarn lint
yarn test    # draft, import, selection, and autofill regression tests
```

## Deployment

From `webapp/`. One command does build → save → upload:

```bash
yarn docker:buildx:upload
```

That is `docker:buildx` (amd64, needed when building on Apple silicon for the
x86 droplet), then `docker:save`, then `docker:rsync` to
`root@cjx3711.com:/root/projects/finance-toolkit/`, then deletes the local tar.

Building on an arm64 machine for the first time needs a builder:

```bash
docker buildx create --name mybuilder --platform linux/amd64
docker buildx use mybuilder
```

To run it locally instead: `yarn docker:build && yarn docker:run`, then visit
http://localhost:5544.

### On the server

`server_scripts/update_finance_toolkit.sh` lives at
`/root/projects/finance-toolkit/` and does the whole swap: stops and removes the
existing container (and the legacy `splitwise-to-toshl` one, which held the same
port), loads the uploaded tar, and starts a new container on 5544.

```bash
cd /root/projects/finance-toolkit
./update_finance_toolkit.sh
```

Verify:

```bash
docker ps --filter name=finance-toolkit
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5544/
```

nginx terminates TLS and proxies `finance-toolkit.cjx3711.com` to 5544;
`split2toshl.cjx3711.com` is a 301 to it. DNS needs nothing — `*.cjx3711.com`
is a wildcard.

To roll back, the previous `splitwise-to-toshl` image is still on the droplet:

```bash
docker stop finance-toolkit && docker rm finance-toolkit
docker run -d --name splitwise-to-toshl -p 5544:5544 splitwise-to-toshl
```
