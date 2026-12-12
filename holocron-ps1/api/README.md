# Codeforces backend

Run these commands from the nested `holocron-ps1` directory with Node 22 or newer. There are no packages to install.

```powershell
node --test shared/check.test.mjs api/api.test.mjs
node api/check-handle.mjs tourist
node api/server.mjs
```

The second command is an independent network smoke test. Replace tourist with any public handle. It prints counts, the latest distinct attempt and the truncation flag, without creating a plan. The tests are offline and never fetch learner records.

## Integration

- Codex 2 should export `const supportsLiveProfiles = true` as a named export in `engine/analyze.mjs` only after its synchronous analyze function supports live history, sparse inputs and fresh recommendations. Restart the server after integrating. The demo engine intentionally receives no learner records.
- Gemini should proxy /api to http://127.0.0.1:8787. Use GET /api/demo?scenario=baseline, progress or struggle for the labeled replay. For a real report, call GET /api/profile?handle=NAME. Refresh uses the same route. Never display a replay as a live result.
- Validate from a second PowerShell window with `Invoke-RestMethod 'http://127.0.0.1:8787/api/profile?handle=tourist'`. Expect 501 with the original engine. Once enabled, check that source is codeforces, scenario is live and meta.cutoff remains stable on refresh.
- IDs look like 1234-A. History is ordered by first graded attempt, with Unix seconds in firstAt and lastAt. A contest attempt later solved during practice still belongs to its original cohort. Elapsed retry time includes breaks. A week of inactivity is a proxy. The API cannot measure reading time, intent or unaided work.
- Reports add meta with cutoff, assignedIds, assignedAttempted, followUp, submissions, distinctProblems, eligibleProblems and truncated. The first plan and baseline are stored locally in api/.cache/plans under a hashed handle. This directory is ignored by Git. Use a single local server process. Do not share this directory. Only the first plan is retained.
- Current mastery can count later successes on earlier tasks. The before/after comparison uses the frozen original history plus distinct new tasks only. The engine owns matching by difficulty, topic and mode. Submission history is capped at ten pages of 1,000. A full last page sets truncated even if there is no further page. Earlier attempts might be missing, so the API suppresses deltaPp for truncated reports.
- Only FINISHED public rounds qualify. The backend excludes known active virtual rounds from both history and recommendations. It cannot detect a virtual round with no visible submissions. It fetches no source code.

## Troubleshooting

| HTTP | Action |
| --- | --- |
| 400 / 404 | Check handle spelling. Pass one handle only. |
| 422 | No eligible history or placement path yet. Offer a practice task. |
| 429 / 503 | Wait and retry once. Avoid extra server instances. |
| 500 | Check plan directory permissions and engine errors. Do not overwrite a saved baseline. |
| 501 | Check engine readiness above. Use the CLI to test network imports independently. |
| 502 / 504 | Check DNS and Codeforces availability, then run the CLI. An incompatible engine report or unavailable recommendation also returns 502. |

Calls share a queue spaced by 2.1 seconds. Each gets a 10-second timeout and at most one retry for transient failures. Contest metadata is cached for five minutes and problems for thirty. For a failed import, use the explicitly labeled demo while connectivity recovers.

[Codeforces methods](https://codeforces.com/apiHelp/methods) · [Object fields](https://codeforces.com/apiHelp/objects) · [Request limit](https://codeforces.com/apiHelp)
