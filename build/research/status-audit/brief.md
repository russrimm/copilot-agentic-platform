# Research brief: status audit of the Preview and "Status not stated" dots

## Goal

A public web page shows the "Microsoft Copilot and Agentic Platform" chart. Every product has a colored status dot that
came from a snapshot dated December 1, 2026. Some dots are stale: for example the GitHub Copilot app and the Microsoft
Copilot harness were still shown as Preview after they became generally available. Today is **December 2, 2026**.

You audit one batch of products. Every product in your batch is currently shown as **Preview** or **Status not stated**.
For each one, find out from **official first-party sources** what its availability status really is today and say
whether the dot should change. The result is published, so be conservative: **propose a change only when the sources
state it clearly.** A wrong dot is worse than a stale one.

## Status vocabulary

| id | Label | Meaning and typical official wording |
|---|---|---|
| `ga` | Generally available | "generally available", "GA", "now available to all customers for production use" |
| `available` | Available | In market, but the sources do not use a GA or preview label. Use sparingly. |
| `rolling` | Rolling out | "rolling out" or roadmap status "Rolling out"; not yet complete |
| `frontier` | Frontier program | Available through the Microsoft 365 Copilot Frontier program |
| `preview` | Preview | "public preview", "private preview", "limited preview", "technical preview", "early access", "production-ready preview" |
| `nostatus` | Status not stated | No official source states a status |
| `retiring` | Retiring | An official retirement or deprecation has been announced |

## Your inputs

- Batch file `build\research\status-audit\batches\<batch>.json` (paths relative to `C:\Scout\copilot-agentic-platform`).
  Each item has `id`, `name`, `layer`, `family`, `chartStatus` (`preview` or `nostatus`) and `leads`: the summary and
  links that were researched earlier for the page. **The leads describe the product; they are not evidence of status.**
  The chart status is the claim you are testing, not a fact.

## Tools

Run every shell call from the project folder, for example `cd C:\Scout\copilot-agentic-platform; node tools\learn-peek.js <url>`.

- `node tools\learn-search.js "<query>" [--top 6]` searches Microsoft Learn (titles, URLs, snippets).
- `node tools\learn-peek.js <url> [--chars 3000] [--headings]` prints HTTP status, title, description, last-updated date and
  the opening text of a Learn or docs.github.com page. Look at the title and the first lines for preview markers such as
  "(preview)" or "This article is prerelease documentation".
- The `web_search` and `web_fetch` tools work for announcements: Tech Community and Microsoft blogs, the GitHub Changelog
  (`github.blog/changelog`), Azure updates, Microsoft 365 Roadmap and release communications, and "What's new" pages.
  docs.github.com renders in the browser, so a plain fetch shows no text; read GitHub Docs through the public source instead,
  for example `https://raw.githubusercontent.com/github/docs/main/content/copilot/<path>.md`.
- The `create` and `edit` tools need absolute paths.

## What counts as evidence

1. **Official first-party sources only**: `learn.microsoft.com`, `www.microsoft.com` (blogs, Microsoft 365 Roadmap, release
   communications), `techcommunity.microsoft.com`, `devblogs.microsoft.com`, `azure.microsoft.com`, `github.blog`
   (changelog), `docs.github.com` (or its source on `raw.githubusercontent.com/github/docs`), `support.microsoft.com`,
   `news.microsoft.com`, `developer.microsoft.com`. Never third-party blogs, news sites, social posts or forums.
2. **The source must be about this product**, under its chart name or a former or alternate name. A source about a feature
   inside the product, a sibling product or an umbrella suite does not decide this item: mark it `supports: "feature"` or
   `"context"`, and it cannot justify a change by itself.
3. **Quote the page.** Copy one or two sentences **verbatim** (at most 350 characters) that state the status. A checker
   re-fetches every URL and confirms the quote is on the page, so do not paraphrase inside `quote`.
4. **Dates.** Record the publication date (and the updated date if shown) as `YYYY-MM-DD`. Prefer the newest official
   statement. If a later official source contradicts an earlier one (a rollback, a rename that restarts preview, a new
   preview of a new capability under the same name), explain it in `evidence`.
5. **Plans are not proof.** Release plans, roadmaps and "coming in <month>" text with a future or unconfirmed GA date do not
   show that GA happened. For a change to `ga` you need a source that says it **is** generally available (an announcement,
   a changelog or release-notes entry, a "What's new" entry under general availability, a roadmap item with status
   Launched or Generally available, or a documentation page that says so). **The absence of a preview label alone is not
   enough.**
6. **Product versus feature.** If the product itself is generally available but some features inside it are in preview, the
   product is `ga`; list the preview features in `scopeNotes`. If the product itself is in preview, keep `preview` even when a
   component is GA. A source that is GA only for some platforms or plans is `mixed`.
7. **Bundled boxes.** Names such as "X and Y", "X / Y" or "Other ..." cover several things. If the members have different
   statuses, the verdict is `mixed` and nothing changes.
8. **Names change.** Search the likely former and alternate names (for example the GitHub Copilot harness is now the
   Microsoft Copilot harness) and the parent product. Mention former names in `scopeNotes`.

## Verdicts

- `change`: official sources show a status different from the chart. `proposedStatus` must differ from `chartStatus`. Needs at
  least one source with `supports: "item"`, a verbatim `quote`, and `confidence` of `high` or `medium`.
- `confirmed`: official sources agree with the chart (a Preview product that is still in preview). Needs one item-level source.
  Not available for `nostatus` items (use `change` or `unresolved`).
- `mixed`: the box covers several parts with different statuses, or availability differs by platform or plan. No change.
- `unresolved`: no official source states the status clearly, the sources conflict, or you could not find the product. No change.
  For a `nostatus` item this means the dot stays "Status not stated".

`confidence`: `high` = a first-party source explicitly states this product's status, with a date and a quote you checked;
`medium` = explicit, but about a closely related name or scope, or a "What's new" listing rather than an announcement;
`low` = anything weaker (allowed only with `confirmed`, `mixed` or `unresolved`).

## Procedure for every item

1. Open the `leads` links with `learn-peek`; note preview markers, the last-updated date and any "What's new" pointer.
2. Search for the announcements: `<name> generally available`, `<name> public preview`, the parent product's "What's new" or
   release notes, Dynamics 365 release plans, Fabric and Azure updates, the GitHub Changelog, Microsoft Purview, Entra, Intune,
   Defender and Sentinel "What's new" pages, the Windows IT Pro blog, the Microsoft 365 Roadmap.
3. Decide the verdict. Budget about 3 to 6 tool calls per item; after 8 calls without a clear answer, mark it `unresolved`.
4. Every URL you put in `sources` must be a page you opened in this session (HTTP 200). Never guess a URL.

## Output

Create **one** file with the `create` tool: `C:\Scout\copilot-agentic-platform\build\research\status-audit\out\<batch>.json`
(for example `batch-03.json`), containing **every** item of the batch exactly once:

```json
{
  "batch": "batch-03",
  "asOf": "December 2, 2026",
  "items": {
    "p-example": {
      "name": "Example product",
      "chartStatus": "preview",
      "verdict": "change",
      "proposedStatus": "ga",
      "confidence": "high",
      "evidence": "One or two plain sentences that say what the sources show for this item, with US-style dates.",
      "sources": [
        {
          "url": "https://github.blog/changelog/2026-06-17-github-copilot-app-generally-available/",
          "title": "GitHub Copilot app generally available - GitHub Changelog",
          "publisher": "GitHub",
          "published": "2026-06-17",
          "updated": "",
          "supports": "item",
          "quote": "The GitHub Copilot app is now generally available for macOS, Windows, and Linux."
        }
      ],
      "scopeNotes": "Optional: features that keep their own preview label, former names, platform or plan limits.",
      "newestSourceDate": "2026-06-17"
    }
  }
}
```

Rules for the file:

- `proposedStatus` equals `chartStatus` unless the verdict is `change`.
- `sources`: 1 to 4 entries when you found any; `[]` only for `unresolved` with nothing found. `supports` is `item`,
  `feature` or `context`. `published` is `YYYY-MM-DD` and not after 2026-12-02. Allowed hosts are listed above.
- `evidence`: 20 to 500 characters, plain text, US English, US-style dates ("June 17, 2026"), no em dashes, no markdown,
  no backticks. State what the sources say about this item, not what you did.
- `scopeNotes` and `newestSourceDate` may be empty strings.

Then run `node tools\validate-status-audit.js build\research\status-audit\out\<batch>.json`. It checks the schema and
re-fetches every source to confirm your quote is on the page. Fix every `ERROR` by editing the file with the `edit` tool and
run it again until it prints `OK`. A `WARN` about a client-rendered page is acceptable; other warnings deserve a second look.

## Constraints

- Change **no other file**. Do not run git, npm or a build. Do not touch the blog repository or any other session's data.
- Use public sources only; skip anything behind a sign-in.
- Do not restate the chart as evidence. "The chart says Preview" proves nothing.
- Finish with a short message: for each item, `id: verdict -> proposedStatus (confidence)`, then anything surprising.
