# Research brief: Microsoft Copilot and Agentic Platform interactive chart

## Goal

An interactive web page shows the "Microsoft Copilot and Agentic Platform" chart (status as of 1 December 2026).
When a person clicks an item, a side panel shows a short explanation and a link to read more on Microsoft Learn.
You are producing that panel content for one batch of items. The audience is IT leaders, architects and
makers who want a quick, trustworthy explanation and a verified place to read more.

**Everything must be grounded.** Most of these products are new and are not in your training data. Base every
statement on Microsoft Learn (or, for GitHub items, docs.github.com) pages you actually read in this session with the
tools below. Never invent features, dates, SKUs, limits or links. If you cannot support a claim, leave it out.

## Your inputs

- Batch file: `build\research\batches\<batch>.json` (relative to `C:\Scout\copilot-agentic-platform`).
  `items[]` entries have `id`, `kind` (product, family or layer), `name`, plus context (`layer`, `family`,
  `status`, `members`, `description`). The chart status is only context: **never contradict it and never restate it**.
- Item kinds:
  - **product**: a box on the chart (for example "Microsoft Copilot Cowork"). Needs `summary`, 2 to 3 `highlights`, a `learn` link.
  - **family**: a product-family header (for example "Microsoft Viva"). Needs `summary` (what the family is and what its members have in common), 0 to 3 `highlights`, and a `learn` link to the family's best overview or hub page.
  - **layer**: a layer or trust rail of the chart. **No summary** (the chart's own text is used). Needs only a `learn` link to the single best overview or hub page for the whole layer, and optionally 1 to 2 `also` links.

## Tools (run from `C:\Scout\copilot-agentic-platform` with the powershell tool)

- `node tools\learn-search.js "<query>" [--top 6]` prints compact Microsoft Learn search results (title, URL, snippet).
  Try several phrasings: the product name, the name plus family context (for example `Copilot Studio agent flows`),
  the name without "Microsoft", and Learn-style titles such as `overview`, `what is`, `get started`, `admin`.
  Search results are ranked loosely; read the titles and snippets, not just the first hit.
- `node tools\learn-peek.js <url> [--chars 2500] [--headings]` prints the final URL, HTTP status, page title,
  description, last-updated date and the opening article text. Read a page with it before you cite it. `STATUS: 200` is required.
- For GitHub items, use the same peek tool on `https://docs.github.com/en/copilot/...` pages.
- The Microsoft Learn MCP tools (`microsoft_docs_search`, `microsoft_docs_fetch`, surfaced via `tool_search_tool`) also work but
  return very large outputs. Prefer the scripts above.
- Budget: about 2 to 3 searches and 1 to 2 peeks per item. Items in the same family often share sources; reuse what you read.

## Output

Work in parts so progress is never lost. After every 8 to 10 items, create a new file
`build\research\out\<batch>.part-1.json`, `.part-2.json`, ... with the `create` tool (never overwrite; use a new number).
Each part is `{ "items": { "<id>": { ... }, ... } }`. When every item in the batch is covered, run:

```
node tools\merge-parts.js <batch>
```

That merges the parts into `build\research\out\<batch>.json` and validates schema, writing rules, US English and that every URL
resolves (it also repairs redirects). Fix every `ERROR` by editing `build\research\out\<batch>.json` directly with the `edit` tool
(do not re-run merge after editing), then run `node tools\validate-enrichment.js build\research\out\<batch>.json --items build\research\batches\<batch>.json --fix`
until it prints `OK`. Review `WARN` lines and fix the ones that are legitimate.

### Item shape

```json
"p-example-product": {
  "summary": "One or two plain sentences, 25 to 45 words.",
  "highlights": ["Concrete capability, requirement or admin fact.", "Another one."],
  "learn": {
    "url": "https://learn.microsoft.com/en-us/...",
    "title": "Page title without the ' | Microsoft Learn' suffix",
    "match": "dedicated"
  },
  "also": [ { "label": "Short link label", "url": "https://learn.microsoft.com/en-us/..." } ],
  "note": "",
  "flag": "",
  "confidence": "high"
}
```

- `learn.match`:
  - `dedicated`: the page is specifically about this product or feature (overview, what is, concept, or its main how-to).
  - `related`: no dedicated page exists; this is the closest page that covers it as part of something broader (name the connection in `note`).
  - `hub`: only a landing or documentation-set page is available (use sparingly).
- `learn` is **required for every item**. Never leave it empty and never point at a page you did not open. Prefer the product's
  overview ("What is ...", "... overview") over a narrow how-to, and prefer the current page over an archived or retired one.
- `also` (optional, at most 2 for products): other genuinely useful pages such as the admin guide, licensing, or API reference
  (Learn), and for **GitHub items the canonical `docs.github.com` page (required for every item in the "GitHub Copilot" family
  and for any other GitHub-branded item)**. Allowed hosts: `learn.microsoft.com` and `docs.github.com` only.
- `note` (optional, shown to users, plain text, at most 25 words): only for facts people must know, for example a rename
  ("Formerly Azure Migrate"), a retirement and its named replacement, or an important prerequisite. For items whose chart status is Retiring,
  explain what is retiring and what replaces it, using the Learn page as the source.
- `flag` (optional, **not** shown to users): anything the maintainer should double-check, for example "Learn labels this feature
  preview while the chart says generally available", or "no Learn page found, used the family hub".
- `confidence`: `high` (dedicated page read and summary fully supported), `medium` (related page or partial support),
  `low` (thin evidence). Be honest; low is useful.
- URLs: use `https://learn.microsoft.com/en-us/...` form. Remove tracking parameters and `#fragments`. Keep a `?view=` parameter only
  when the page needs it (for example Microsoft Graph beta pages). Copy URLs from search results or peek output; do not guess paths.

## Writing rules

- **US English only** (American spelling and usage): for example color, organization, center, license, optimize, catalog, analyze, labeled.
- Plain, neutral, factual. Present tense. No marketing superlatives ("powerful", "seamless", "cutting-edge"), no hype, no emoji.
- No em dashes (use a comma, colon, parentheses or an en dash with spaces). No markdown, bullets or backticks inside strings.
- Do not write the product name as the entire first clause every time; vary openings, and never begin with "This".
- Do not state availability or status ("in preview", "generally available", "GA"), dates, prices or version numbers
  unless they are the essential point of a `note`. The chart shows status; it is the source of truth.
- `summary`: what it is and what it lets someone do, in 25 to 45 words (hard limit 60).
- `highlights`: 2 to 3 short, concrete, non-overlapping facts, each 5 to 16 words (hard limit 24): capabilities, where admins manage it,
  prerequisites, who it is for. They must be supported by pages you read. Do not repeat the summary.
- Use the official product name as it appears in the item `name`; do not rename products. If Learn uses an older or different name,
  mention it in `note`.

## Hard cases

- Newer or renamed items: search the likely former or alternate names and the feature's parent product
  (for example Azure Catalyst was formerly Azure Migrate; Azure Agent Grid was internally named Agent Fabric).
- Items that bundle several things in one box ("X and Y"): summarize the shared idea; link the page that covers most of it; mention the other in `note` or `also`.
- Items with no dedicated Learn page (common for GitHub Copilot features): link the closest Learn article as `related`
  (for example a Visual Studio, VS Code or Azure article about the feature, or the Microsoft 365 Copilot docs hub) and add the docs.github.com page in `also`.
  Do not mark a loosely connected page `dedicated`.
- If after about three distinct searches nothing relevant exists, use the best `related` or `hub` page, set `confidence` to `low`,
  explain in `flag`, and write a conservative summary using only what the page supports plus what the item name and family context clearly say.
- Sensitivity: this content is public. Do not include customer names, internal-only information or anything from outside Learn / docs.github.com.

## Hints (verify before use; these were seen in earlier searches)

- Copilot Cowork: `https://learn.microsoft.com/en-us/copilot/cowork/` (overview), `.../cowork/get-started`, `.../cowork/use-cowork`, admin: `.../cowork/cowork-admin-governance`.
- Copilot Code: `https://learn.microsoft.com/en-us/copilot/code/overview`.
- Copilot Managed Runtime: `https://learn.microsoft.com/en-us/microsoft-365/copilot-managed-runtime/` and admin overview `https://learn.microsoft.com/en-us/microsoft-365/admin/manage/apps/`.
- Microsoft Agent 365: `https://learn.microsoft.com/en-us/microsoft-agent-365/overview`.
- Work IQ: `https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/`.
- Microsoft Perception: `https://learn.microsoft.com/en-us/security/agentic-security/agentic-security-get-started`.
- Azure Agent Grid: `https://learn.microsoft.com/en-us/azure/agent-grid/overview`.
- Docs sets worth checking for families and layers: `/copilot/microsoft-365/`, `/microsoft-365/copilot/`, `/microsoft-copilot-studio/`, `/power-platform/`,
  `/viva/`, `/dynamics365/`, `/azure/ai-foundry/` (also search "Microsoft Foundry"), `/fabric/`, `/purview/`, `/security/`, `/defender/`, `/entra/`.

## When you finish

Reply with at most 150 words: the batch name, counts of items by `match` type and `confidence`, and a short list of the items you
`flag`ged or marked `low`. Do not paste the JSON into your reply.
