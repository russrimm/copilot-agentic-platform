# Microsoft Copilot and Agentic Platform: interactive chart

> **Private repository.** It holds the full 295-item data set, including 7 pre-release items that no public Microsoft or GitHub page names
> (`site.omit.json`), and it was derived from a sensitivity-label protected deck. The deck is not in it and must never be committed
> (`*.pptx` is git-ignored). For anything public, use `npm run build:site` (the blog) or `npm run build:pages` (GitHub Pages).

A single-file, interactive version of the "Microsoft Copilot and Agentic Platform" chart (295 solutions, status as of
December 1, 2026). Select any product, family or layer to read what it is and open its Microsoft Learn documentation.

**Open:** `copilot-agentic-platform-interactive.html` (self-contained; works from disk or any web host, no server needed).

- Search (`/`), status filters, jump links, shareable `#links`, arrow-key navigation, light and dark themes.
- Docked details panel on wide screens; bottom sheet and collapsible filters on narrow screens.
- Add `?scoutTheme=dark` (or `light`) to force a theme.

## Rebuild

```
npm ci
npm run build        # inlines src/, data/ and assets/ into the HTML file
npm run check        # build + lint (ESLint, html-validate) + browser QA
npm run verify:links # HTTP-checks every Microsoft Learn / GitHub Docs link in data/enrichment.json
```

Built and tested on Node.js 26. The browser QA drives Chromium through `playwright-core`: it uses a Playwright Chromium from
`%LOCALAPPDATA%\ms-playwright` if one is installed, otherwise Edge, or the executable named in `CHROME_PATH`.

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

`node build.js --pages` writes the same 288-item page as the blog build, but self-contained: an inline icon, absolute links and no
blog-only head metadata. Its canonical URL is the blog page, so search engines treat the GitHub Pages copy as a mirror.
`tools/check-public.js` fails the build if any item in `site.omit.json` (by name or id) appears in the page or the product total is wrong,
and the workflow runs it before it uploads anything. Only `pages/index.html` is published; the source, data and research stay private.

To publish an omitted item after it is announced, delete its entry from `site.omit.json` and push to `main`; the guard follows that file.
To take the page down: `gh api -X DELETE repos/russrimm/copilot-agentic-platform/pages`.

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
