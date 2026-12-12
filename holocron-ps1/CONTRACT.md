# Shared contract v1

Run `node api/server.mjs` in the repo root. Use `node --test shared/check.test.mjs` as the integration check. Both are local. Do not edit shared tests to hide a failure.

## HTTP

- GET /api/demo?scenario=baseline, progress or struggle. Use one value per request. GET /api/demo defaults to baseline. Each returns one report. A replay replaces the previous report without mutating history.
- GET /api/profile?handle=NAME returns the same report shape after Codex 1 and Codex 2 integrate. The starter returns 501. Never silently replace a live request with synthetic data.
- Error responses use a non-2xx status with JSON { "error": "human-readable message" }.
- Use the API at http://127.0.0.1:8787 through a frontend dev proxy for /api. All demo data is synthetic. No external service is required for the demo.

## API to engine

Call `import {analyze} from '../engine/analyze.mjs'` then `analyze(input)`. The engine is synchronous and pure. See shared/demo.mjs for a complete input. For a real handle use source "codeforces" and scenario "live".

- history is ordered oldest first with one record per distinct problem. Each record has id (string), topic (primary concept, string), rating (number or null), mode ("practice" or "contest"), period ("before" or "after"), solved (boolean), retries (integer), retryMinutes (number or null) and unresolved7d (boolean).
- Use the public contest ID and index together for a stable problem ID. Group graded submissions through the first acceptance. Retries count additional judged attempts beyond the first. Ignore submissions after the first acceptance. No acceptance and no new attempt for a week is a proxy for inactivity. It is not proof of abandonment.
- retryMinutes is elapsed time between the first judged submission and first acceptance after a retry. Unknown for one-shot solves or unsolved tasks. It can include breaks. Record actual elapsed study time only if the learner starts a timer. Never use code execution time for this.
- Set period from the first attempt relative to the saved plan cutoff. Only fresh tasks count as new evidence. Exclude cross-period attempts from matched impact estimates. Preserve baseline measurements at plan creation.
- catalog contains eligible problems with id, title, topic, rating and url (null for demo). Keep all tags as an optional tags list. Pick one shared primary topic for history and catalog. For the demo, prefer "shortest paths" over "graphs" if both tags occur. Avoid double-counting target problems as independent prerequisite evidence.
- On live data, agree on supported topic names. Start with exact Codeforces English tags. Use curated problem labels for subtopics that lack reliable tags.

## Engine to UI

The exact example is the JSON returned by GET /api/demo. Every report has handle, source, scenario, nodes, edges, diagnosis, evidence, path and comparison.

- nodes[] has topic, mastery (0 to 100 or null), plus stats. edges[] contains [prerequisite, target] pairs. A relation means a suggested learning order. The graph is a teaching model.
- stats includes attempted, solved, successPct, retries, unresolved7d, meanRetryMinutes. Unavailable rates and times are null. The sample mastery rule is a smoothed success percentage over the last five attempts, rounded from 100 × (solves + 1) / (attempted + 2). No attempts means unknown.
- diagnosis is a short hypothesis. evidence[] contains plain strings. path[] contains ordered stages with topic, rating, reason and problems[] in catalog shape. Render missing recommendations explicitly.
- comparison contains topic, rating, mode, before and after stats, and deltaPp (percentage points or null). For insufficient comparable samples, show a pending state. All UI fields are data, never HTML.
- The starter uses a two-topic graph and fixed practice bands for the synthetic learner only. Replace these assumptions before live use. The API must never display this fixed diagnosis for unrelated real users.

## Codeforces references

[Methods](https://codeforces.com/apiHelp/methods) · [Objects](https://codeforces.com/apiHelp/objects) · [Request limits](https://codeforces.com/apiHelp)
