# Microsoft Copilot and Agentic Platform: interactive chart

> **Private repository.** It holds the full 295-item data set, including 7 pre-release items that no public Microsoft or GitHub page names
> (`site.omit.json`), and it was derived from a sensitivity-label protected deck. The deck is not in it and must never be committed
> (`*.pptx` is git-ignored). For anything public, use `npm run build:site` (the blog) or `npm run build:pages` (GitHub Pages).

A single-file, interactive version of the "Microsoft Copilot and Agentic Platform" chart (295 solutions, status as of
December 1, 2026). Select any product, family or layer to read what it is and open its Microsoft Learn documentation.

**Open:** `copilot-agentic-platform-interactive.html` (self-contained; works from disk or any web host, no server needed).

![The full chart in the light theme: six layers and three trust rails, with the search box, status filters and layer jump links above it](docs/screenshots/overview-light.png)

## Features

**Explore the chart**

- Six layers (People and the flow of work, Agentic work, Agents and plugins, Build, Microsoft IQ, Platform) and three trust rails (Observe and govern, Protect data, Defend), grouped by product family, with every one of the 295 solutions shown as a card.
- Layer jump links under the toolbar scroll to a layer and highlight it. A scrollspy marks the layer you are reading.
- Arrow keys move between cards (left and right in reading order, up and down by position); `Enter` or `Space` opens one.

**Search and filter**

- Search (press `/` to focus it) matches names, families, layers, summaries and highlights. Several words must all match, and the matching text is highlighted on the cards.
- `Enter` in the search box opens the best match: an exact name first (so "copilot studio" opens Microsoft Copilot Studio), then a name that contains the query, then any other match, each in chart order. `Esc` clears the search.
- Seven status filters (Generally available, Available, Rolling out, Frontier program, Preview, Status not stated, Retiring), each with its count. Select one or more to filter; the legend in "How to read" does the same.
- "Only matches" hides everything that does not match instead of dimming it. The result count and "Clear filters" reset everything, and screen readers hear the number of matches.
- Filters live in the address bar (`?q=mcp&status=preview,frontier&only=1`), so a filtered view can be shared or bookmarked, and the `#link` of a selected product travels with it.
- While a filter is on, Previous and Next in the details panel walk only the matches, and the panel says where the product is ("Match 3 of 41").

![Searching for "MCP": 32 of 295 solutions match, the others are dimmed, and the best match, the product named MCP, is open in the details panel](docs/screenshots/search.png)

![Filtering to Preview with "Only matches" on: 41 of 295 solutions remain](docs/screenshots/status-filter.png)

**Read the details**

- Select any product, family or layer to open the details panel. A product shows its status and what that status means, a summary, highlights, a "Good to know" note (or a "Retiring" warning that names the replacement), a Microsoft Learn link with extra Learn and GitHub Docs links, a "Where it sits" locator, and the other products in its family.
- A status that was corrected after the source chart says so ("Status corrected on December 2, 2026 against official sources; the source chart showed Preview"), so the dots that differ from the deck can be told apart.
- Previous and Next step through products in chart order, and Copy link copies a shareable URL.
- A family panel adds its status mix and member list; a layer panel adds its status mix and product families.
- Items without a dedicated Learn page link the closest related article or documentation hub, and the panel says so.
- "How to read" explains the layers, the status markers and the reading tips.

![The details panel for Microsoft 365 Copilot (Premium), with its status, summary, highlights and Microsoft Learn link](docs/screenshots/product-details.png)

![The "How to read" panel: six layers, three trust rails, the status legend and reading tips](docs/screenshots/guide.png)

**Share, theme and use anywhere**

- Every selection has a shareable `#link` (for example `#p-microsoft-365-copilot-premium`); opening a link selects that item and scrolls to it.
- Light and dark themes: the toggle remembers your choice, otherwise the page follows your system setting. Add `?scoutTheme=dark` (or `light`) to force a theme.
- Docked details panel on wide screens; on narrow screens the details open as a bottom sheet and the filters collapse behind a Filters button.
- Keyboard and screen reader support: skip link, visible focus, labeled controls, live announcements, and reduced-motion support.
- While the page is still being built it shows only the masthead with a "Loading the chart…" note, so nothing jumps when the chart arrives. With scripts turned off it says so and links to Microsoft Learn instead of showing controls that do nothing.

![The dark theme with the details panel docked beside the chart](docs/screenshots/dark-theme.png)

![The mobile layout: collapsible filters and a bottom sheet with the product details](docs/screenshots/mobile-sheet.png)

## Rebuild

```
npm ci                # .npmrc skips install scripts; no dependency needs one
npm run build         # inlines src/, data/ and assets/ into the HTML file
npm run check         # build + lint (ESLint, html-validate) + tool tests + browser QA
npm run test:tools    # node --test: build and Content-Security-Policy guard, research-tool network guard, serve-csp, validators
npm run verify:links  # HTTP-checks every Microsoft Learn / GitHub Docs link in data/enrichment.json
```

Built and tested on Node.js 26; `package.json` allows Node 22.22 and newer, or 24.8 and newer, which is what `html-validate` 11 needs. The browser QA drives Chromium through
`playwright-core`: it uses a Playwright Chromium from `%LOCALAPPDATA%\ms-playwright` if one is installed, otherwise Edge, or the executable named in `CHROME_PATH`.
Its expected counts (for example how many products are Retiring) are read from the data in the page, so a status audit does not break it.

### Screenshots

The images in this README live in `docs/screenshots/`. Regenerate them after a visual change with `tools/shoot.js` (same browser lookup as the QA):

```
node tools/shoot.js --out docs/screenshots/overview-light.png --theme light
node tools/shoot.js --out docs/screenshots/product-details.png --hash p-microsoft-365-copilot-premium
node tools/shoot.js --out docs/screenshots/search.png --type "#search=MCP" --key Enter --wait 1200
node tools/shoot.js --out docs/screenshots/status-filter.png --click '.chip[data-status="preview"]' --click '.switch' --wait 1000
node tools/shoot.js --out docs/screenshots/guide.png --click '[data-action="guide"]'
node tools/shoot.js --out docs/screenshots/dark-theme.png --theme dark --hash p-microsoft-365-copilot-premium
node tools/shoot.js --out docs/screenshots/mobile-sheet.png --w 390 --h 844 --dpr 2 --hash p-microsoft-365-copilot-premium
```

The screenshots show the full 295-item standalone build, so they include pre-release items. This is a private repo, so that is fine here; do not reuse them in a public place.

## Security

- **Content-Security-Policy.** The standalone page and the GitHub Pages build carry their own policy in a `<meta http-equiv="Content-Security-Policy">` tag, because neither can send response headers: `default-src 'none'`, scripts and styles allowed only by the SHA-256 hash of each inline block (computed by `build.js` once the page is assembled), `img-src data:`, no network access, `base-uri 'none'` and `form-action 'none'`. Nothing else can run or style the page, even if data ever carried markup. `tools/check-public.js` fails the Pages build when the tag is missing or a block is not covered, and the browser QA runs under the policy, so any violation fails its console check. The blog build gets no tag because its host sends its own policy; `frame-ancestors` can only be set there, not from a meta tag.
- **Research tools.** The URLs they fetch come from research output, so `tools/lib/net.js` treats them as untrusted: https only, no credentials, no IP addresses, `localhost` or intranet names, no host that resolves to a private, loopback or link-local address, every redirect hop is checked before it is requested, and a response is capped at 8 MB.
- **Local servers.** `tools/serve-csp.js` no longer serves files from a sibling folder whose name starts with the served folder's name.
- **Supply chain.** Actions in the workflows are pinned to commit SHAs, installs skip lifecycle scripts (`npm ci --ignore-scripts` in CI, `.npmrc` locally), Dependabot proposes npm and Actions updates every week, and `html-validate` 11 removed the vulnerable `glob` and `minimatch` chain from the dev dependencies. `npm audit` still lists `cross-spawn` (a dependency of ESLint) because no patched release exists yet; it is a dev-only tool.

## Performance

The chart is a long stack of independent layers, so on load only the layers near the top of the window are rendered right away. The others are skipped (`content-visibility: auto`) and stand in at an estimated height, and 1.5 seconds after the chart is built the page starts rendering them one at a time, whenever the browser is idle. Chromium leaves skipped content out of the accessibility tree, so the staging is only a startup optimization: the idle pass completes the tree within seconds, and the first Tab press, a jump link, a link to a product, Enter in the search box, Previous or Next, and the arrow keys between rows all render every remaining layer at once (which also makes those scrolls land exactly). Only the first 24 cards animate in, and a card's hover shadow stays inside its layer's padding, because a layer clips what its cards paint. Until the script has built the chart, only the masthead and a "Loading the chart…" note are shown, which removes the layout shift a late script used to cause. Measured on one Windows machine with the CPU slowed 4× (median of 9 page loads, before and after; the first row is the median of 15 interleaved loads):

| | 1600 px window | 390 px window |
|---|---|---|
| First frame that shows the chart | 2.4 s to 1.8 s | 3.2 s to 1.6 s |
| Total blocking time | 3.1 s to 1.8 s | 3.7 s to 2.3 s |
| Longest main-thread task | 1.7 s to 0.7 s | 1.7 s to 0.7 s |
| Layout shift when the script arrives late | 0.8 to 0 | 0.1 to 0 |

Without the CPU slowdown, the chart appears about a quarter sooner in a 1600 px window (0.50 s to 0.37 s). The remaining layers are rendered, not dropped: they are rendered in slices while the page is idle instead of in one block before the first frame. `tools/profile.js` profiles a page load, and `tools/qa.js` checks the staging (group A), the accessibility tree (group I), the layout shift (group L) and the scroll landing (group M).

## Continuous integration

- `.github/workflows/pages.yml` tests the tools, builds and lints the standalone page, builds the public page and runs `tools/check-public.js` on it, then deploys it to GitHub Pages.
- `.github/workflows/ci.yml` runs on every pull request: the tool tests, a check that the committed standalone page equals a fresh build, lint, and `npm run check:pages`. A second job runs the browser QA on the runner's Chrome; it may fail without blocking a merge until it has been seen passing on Linux (fonts differ from the Windows machine the suite was written on), then remove its `continue-on-error`.
- `.github/workflows/link-check.yml` runs `npm run verify:links` every Monday and fails when a Learn or GitHub Docs link stops resolving.

## Publish to russrimmerman.com

The blog (Astro on Azure Static Web Apps, repo `russrimm/Russ-Rimmerman-Blog`) serves any file under its `public/` folder as-is, so the
chart ships as one page at `https://www.russrimmerman.com/copilot-agentic-platform/`.

```
npm run build:site   # writes site/copilot-agentic-platform/index.html
```

The site build is the standalone page plus what the blog's CI (`npm test`, which runs `check-site`) and its Content-Security-Policy need:
canonical, icons, Open Graph, Twitter and JSON-LD metadata, an explicit `label[for]`, and a disclaimer footer. Styles are set through the
CSSOM because the policy blocks `style=""` attributes. It also leaves out every item in `site.omit.json` (pre-release products that no
public Microsoft or GitHub page names), because the blog repo is public. Remove an entry and rebuild to publish it once it is announced.
`site.config.json` holds the origin, path and author data.

To release: copy the file to `public/copilot-agentic-platform/index.html` in the blog repo, run `npm test` there, and open a PR.

To run the browser QA against a CSP-enforcing server or a deployed URL:

```
node tools/serve-csp.js <blog-dist-dir> [port]   # serves a blog build with its staticwebapp.config.json headers on 127.0.0.1
QA_URL=https://www.russrimmerman.com/copilot-agentic-platform/ QA_PRODUCTS=288 npm run qa
```

`QA_PRODUCTS` and `QA_FAMILIES` set the expected counts (defaults 295 and 38, which match the standalone build).

## Public page (GitHub Pages)

The repo stays private. `.github/workflows/pages.yml` publishes only the built page, on every push to `main`, at
https://russrimm.github.io/copilot-agentic-platform/.

```
npm run check:pages   # builds pages/index.html, runs the guard below, and html-validates the result
```

`node build.js --pages` writes the same 288-item page as the blog build, but self-contained: an inline icon, absolute links, no
blog-only head metadata, and its own Content-Security-Policy tag (see Security). Its canonical URL is the blog page, so search engines treat the GitHub Pages copy as a mirror.
`tools/check-public.js` fails the build if any item in `site.omit.json` (by name or id) appears in the page, the product total is wrong,
or the policy tag is missing or does not cover every inline block, and the workflow runs it before it uploads anything. Only `pages/index.html` is published; the source, data and research stay private.

To publish an omitted item after it is announced, delete its entry from `site.omit.json` and push to `main`; the guard follows that file.
To take the page down: `gh api -X DELETE repos/russrimm/copilot-agentic-platform/pages`.

## Status audit

On December 2, 2026 every product the public chart showed as Preview or "Status not stated" was checked against official Microsoft and
GitHub sources, and the confirmed corrections were added to `data/status-overrides.json`. The records live in `build/research/status-audit/`:
`brief.md` and `review-brief.md` (the rules), `batches/`, `out/` and `review/out/` (each item's verdict, dated sources and verbatim quotes),
`blog-audit.json` (a read-only cross-check against the audit that the blog's copy of the page uses) and `report.md` (the result, including
everything left unchanged and why).

```
node tools/make-status-audit-batches.js       # lists the items to check and splits them into research batches
node tools/validate-status-audit.js <file>    # schema check; re-fetches every source to confirm the quoted sentence is on the page
node tools/make-status-review-batches.js      # selects what needs an independent review
node tools/apply-status-audit.js [--dry-run]  # applies the reviewed corrections and writes report.md
```

A correction needs an official first-party source about that product, with a dated, verbatim quote, and an independent review. Plans and
forecast dates are not proof, a product whose parts are in different states stays as it was, and the "How to read" panel says how many
dots were corrected.

## Where things come from

| Part | Source | How it was made |
|---|---|---|
| Layout, product names, status dots, layer text | The deck (a sensitivity-label protected file) | `tools/extract-deck.ps1` and `tools/export-icons.ps1` read a throwaway copy through PowerPoint; `tools/build-catalog.py` and `tools/build-icons.py` rebuild `data/catalog.json` and `assets/icons/` and assert the counts on the deck's "How to read" slide |
| Summaries, highlights, links | Microsoft Learn (GitHub items also link docs.github.com) | Researched per batch with `tools/learn-search.js` and `tools/learn-peek.js`, then independently reviewed; `tools/merge-enrichment.js` writes `data/enrichment.json` |

The research briefs, per-batch outputs and the maintainer report are kept in `build/research/` for traceability.

The deck is not in this repo. Rebuilding the page does not need it; only regenerating `data/catalog.json` and `assets/icons/` does
(`tools/extract-deck.ps1 -Src <deck>` and `tools/export-icons.ps1 -Src <deck>` need PowerPoint, and `tools/build-icons.py` needs Pillow).

## Notes

- Status comes from the chart and varies by tenant. Summaries describe what Learn says and never restate status.
- Status corrections made after the chart's date (December 1, 2026) live in `data/status-overrides.json`, not in `data/catalog.json`, which stays a faithful extraction of the deck. `build.js` applies them to every build and fails if an entry's `from` no longer matches the catalog, for example after re-extracting from a newer deck; delete the entry then. To correct another product, add an entry with its `id`, current `from` status, new `to` status and the evidence.
- The HTML does not carry the deck's sensitivity label, and the standalone build contains every item in the deck. Apply your normal handling before sharing it.
- Items without a dedicated Learn page link the closest related article or documentation hub, and the page says so.
