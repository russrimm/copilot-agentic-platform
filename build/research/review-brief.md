# Review brief: independent verification of Learn-grounded chart content

You are the **independent reviewer**. A different agent already wrote a summary, highlights, optional note and Microsoft
Learn link for each item in your batch. Your job is to re-verify them against the **live sources** and correct anything
that is unsupported, inaccurate, misleading, or pointing at the wrong page. You are not rewriting for style.

Read `build\research\brief.md` first (project context, item shape, writing rules, US English, allowed hosts). Everything
there still applies to the content you keep or fix. This file only adds the review procedure.

## Your inputs

- `build\research\review\batch-NN.json` (your batch; paths are relative to `C:\Scout\copilot-agentic-platform`).
  Each item has `id`, `kind`, `name`, context (`layer`, `family`, chart `status`), `reasons` (why it was selected),
  the researcher's `flag` (maintainer-only notes) and `confidence`, and `current`: the text and links shown to users.
- Tools (run from the project folder with the powershell tool, starting every call with `cd C:\Scout\copilot-agentic-platform;`):
  - `node tools\learn-peek.js <url> [--chars 3000] [--headings]` reads a page (status, title, description, date, text).
  - `node tools\learn-search.js "<query>" [--top 6]` searches Microsoft Learn.
  - The `create` and `edit` tools need absolute paths.

## Procedure for every item (do not skip any)

1. **Open the primary link** (`current.learn.url`) with `learn-peek` and read enough text to judge it. Open `also` links
   when they back a claim in the summary, highlights or note.
2. **Link check.** Is this the best page for the item, and is `learn.match` honest?
   - `dedicated` only if the page is specifically about this product or feature.
   - `related` if it covers the item only as part of something broader, `hub` for a landing page.
   - If a clearly better page exists (found with 1 to 3 searches), replace `learn` (and fix `match`). Never invent URLs.
3. **Claim check.** Every claim in `summary`, each `highlights` entry and `note` must be supported by a page you read.
   Remove or rewrite anything unsupported, speculative, outdated, or about a different product. Keep what is correct.
4. **Policy check** (fix if violated):
   - Never state or imply availability or status (preview, generally available, GA, rolling out, retiring soon...) in the
     summary or highlights; the chart shows status separately. `note` may mention a retirement or rename only if the
     Learn page says it, and for items whose chart status is **Retiring** the note must say what retires and what replaces it.
   - Never contradict the chart status; put such disagreements in `flag` (maintainer-only), not in user-visible text.
   - Dates, version numbers, regions, prices and SKUs: keep only when essential and clearly supported; otherwise remove.
   - Names: use the item's `name` as written. If Learn calls it something else, say so in `note`.
   - US English; no em dashes; no markdown; summary 25 to 45 words (hard max 60); product highlights 2 to 3, each 5 to 16 words.
   - Links only on `learn.microsoft.com` or `docs.github.com`.
5. **Verdict.** `ok` when nothing needs to change, `fix` when you change anything.

Be skeptical but fair. The most valuable catches are: a summary that describes a different product, a link that
loops to an unrelated page, invented specifics (numbers, limits, dates), and `related` pages whose connection to the item is weak
(in which case look for a better page or say so honestly in `note` and lower `confidence`).

## Output

Work in parts: after every 8 to 10 items, create a **new** file with the `create` tool (never overwrite):
`build\research\review\out\review-NN.part-1.json`, `review-NN.part-2.json`, ... where NN matches your batch number.
Each part is `{ "items": { "<id>": { ... } } }` and **every item in your batch must appear exactly once** with a verdict.

```json
"p-example": {
  "verdict": "fix",
  "reason": "Short reason in plain English (maintainer-only).",
  "fixes": {
    "summary": "Replacement summary (only the fields you change).",
    "highlights": ["Replacement list (always the full list)", "Second"],
    "note": "Replacement note, or an empty string to remove it.",
    "learn": { "url": "https://learn.microsoft.com/en-us/...", "title": "Page title", "match": "dedicated" },
    "also": [ { "label": "Label", "url": "https://learn.microsoft.com/en-us/..." } ],
    "flag": "Maintainer-only remark, or empty string to clear.",
    "confidence": "high"
  }
}
```

For `ok` items give `{ "verdict": "ok", "reason": "short evidence, for example 'summary matches overview page'" }`.
Only include fields you change in `fixes`. When you change `learn`, make sure the URL returned `STATUS: 200` in `learn-peek`.

When all parts exist, merge them into one file and sanity-check the fixes with the project validator:

```
node tools\merge-review-parts.js NN
```

It writes `build\research\review\out\review-NN.json`, checks coverage against your batch, applies your fixes to a temporary copy of the
current content and validates schema, word counts, US English and URLs. Fix any `ERROR` by editing your **part** files
(create a corrected part with a higher number; later parts override earlier ones) and run it again until it prints `OK`.

Do not edit any other project file. Do not modify `data\`, `build\research\out\` or `src\`.

## When you finish

Reply with at most 150 words: the batch number, how many items were `ok` versus `fix`, and the three most significant
problems you found (item id plus one line each). Do not paste the JSON.
