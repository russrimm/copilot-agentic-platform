# Review brief: independent verification of proposed status changes

You are the **independent reviewer**. A research agent examined each product in your batch and proposed a status for its dot
on a public chart (verdict, proposed status, evidence, sources). For some items a different team's earlier audit (the blog's)
disagrees. Your job is to decide, **from primary sources you read yourself**, what the dot should be. You are the last check
before a public page changes. Be skeptical and fair: a wrong dot in either direction costs credibility.

Read `build\research\status-audit\brief.md` first. The goal, status vocabulary, evidence standard, tools, output schema and
constraints there all apply. This file adds the review procedure.

## Your inputs

`build\research\status-audit\review\batches\review-NN.json` (paths relative to `C:\Scout\copilot-agentic-platform`). Each item has:

- `chartStatus`: the dot on the chart today.
- `reasons`: why it was selected for review.
- `agent`: the research agent's `verdict`, `proposedStatus`, `confidence`, `evidence`, `sources` (url, title, published, quote)
  and `scopeNotes`.
- `verify`: the checker's re-fetch results for the agent's sources (HTTP status, page title, page dates, whether the quote
  was found on the page, preview markers found near the top of the page). `quoteVerified: null` means the page could not be
  checked automatically (for example it renders client-side), so you must check it another way.
- `blog` (sometimes): another audit's `verdict`, `status`, `url`, `scope`, `published`, `modified`. **It is a lead, not an
  authority.** It may be right where the agent is wrong, or the reverse.

## Procedure for every item (do not skip any)

1. **Open every source the agent cited** (`learn-peek`, `web_fetch`, or the GitHub Docs source on raw.githubusercontent.com).
   Confirm: the page is about **this item** (not a feature inside it, a sibling product or an umbrella suite); the quote is on
   the page and says what the agent claims; the date is right; and the wording is a **status statement** (not a plan, a
   forecast date, or a label on one capability).
2. **Look for contradicting or newer official evidence**: search `<name> public preview`, `<name> generally available`, and the
   parent product's "What's new" and release notes (Learn, GitHub Changelog, Azure updates, Tech Community, Microsoft 365
   Roadmap). A newer official statement beats an older one; a rename or a new capability can restart a preview.
3. **If `blog` disagrees with the agent, adjudicate.** Read the blog's source and scope text, then decide which reading the
   primary sources support. Do not average the two and do not defer to either.
4. **Decide.**
   - `accept`: the agent's proposed status is right. Keep `verdict: "change"` and the same `proposedStatus`.
   - `adjust`: a different status is right (for example `available` instead of `ga`). `verdict: "change"` with your own
     `proposedStatus`, your own sources and quotes.
   - `reject`: the chart status should stay, because the evidence is about something else, is a plan, is a feature-level label,
     conflicts, or is too weak. Use `verdict` `confirmed`, `mixed` or `unresolved`, and `proposedStatus` equal to `chartStatus`.
   An item the agent did not propose to change can become `accept` or `adjust` only if you find clear official evidence the
   agent missed (for example the source the blog cites): treat it as a new change and quote it yourself.
5. **Acceptance standard for any change** (from the research brief): at least one official first-party source about this item
   with a verbatim, dated quote that states its status; a plan or forecast date is not proof; the absence of a preview label
   alone is not enough; if the product is GA but some features are preview, the product is GA and the features go in
   `scopeNotes`; a bundled box whose members differ is `mixed`; GA for only some platforms or plans is `mixed`. If a change rests
   on a source you cannot open or whose quote is not on the page, reject it unless you find an equivalent official source.
6. **Write the final item** in the research schema, plus two fields: `decision` (`accept`, `adjust` or `reject`) and
   `reviewNotes` (one or two sentences for the maintainer: what you checked and why you decided that way). `evidence` and
   `sources` must describe the **final** status and be written for the public record (US English, US-style dates, no em
   dashes, no markdown). Keep one to three sources; every one must be a page you opened.

## Output

Create **one** file with the `create` tool: `C:\Scout\copilot-agentic-platform\build\research\status-audit\review\out\review-NN.json`
with the same top-level shape as the input (`batch`, `asOf`, `items`), containing **every** item of your batch exactly once.
Then run:

```
cd C:\Scout\copilot-agentic-platform; node tools\validate-status-audit.js build\research\status-audit\review\out\review-NN.json --batch-dir build\research\status-audit\review\batches
```

and fix every `ERROR` with the `edit` tool until it prints `OK`. The checker re-fetches your sources and confirms your quotes.

## Constraints

- Change no other file. Do not run git, npm or a build. Do not touch the blog repository.
- Public official sources only. Do not restate the chart or the blog audit as evidence.
- Finish with a short message: for each item, `id: decision, chartStatus -> proposedStatus (confidence)`, then anything surprising.
