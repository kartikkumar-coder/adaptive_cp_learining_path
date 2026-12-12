# Codeforces backend

Run these commands from the nested `holocron-ps1` directory with Node 22 or newer. There are no packages to install.

```powershell
node --test shared/check.test.mjs api/api.test.mjs api/integration.test.mjs
node api/check-handle.mjs tourist
node api/server.mjs
```

The second command is an independent network smoke test. Replace tourist with any public handle. It prints counts, the latest distinct attempt and the truncation flag, without creating a plan. The tests are offline and never fetch learner records.

## Integration

The integration suite tests the demo HTTP contract by default. Once the live engine is ready it also passes synthetic Codeforces records through the installed engine, submits an assigned drill in memory and checks repeated refreshes. The frontend test needs the API and Vite servers running. In another terminal, replace the port below with the one Vite printed.

```powershell
$env:HOLOCRON_WEB_URL = 'http://127.0.0.1:5173'
node --test api/integration.test.mjs
```

The frontend check validates HTML and the API proxy. It does not inspect rendered components. A skipped check indicates that the corresponding dependency was unavailable.

### Keeping the original goal visible

For a separate progress panel, read `meta.firstPlanComparison`. It retains the initial topic, rating and mode even if the main recommendation changes. Each of `before`, `after` and `assigned` contains attempted, solved and successPct. The assigned counts are the subset of matched follow-up attempts from the first plan. Never add them to the after counts. The percentage-point change compares all matched attempts and stays null for truncated history or fewer than three problems in either period. This is descriptive evidence. It cannot establish that the plan caused the change. Older saved plans without a target return null.

### Rehearsing an outage

1. Check `GET /api/health`. The liveEngine field indicates whether the installed engine has opted in. Health does not call Codeforces or guarantee internet access.
2. With the live engine enabled, open `/api/profile?handle=NAME` online once. Verify that meta.stale is false and meta.snapshotWriteFailed is absent.
3. Use `/api/profile?handle=NAME&offline=1` to rehearse offline, even after restarting the server. It makes no upstream requests. It returns 404 if no valid report from the last 24 hours is available. The ordinary endpoint also falls back to a saved report on upstream 429, 502, 503 or 504 errors. An unknown handle or engine error never triggers fallback.
4. For the UI, use meta.stale to show a prominent saved-report banner with the time from `new Date(meta.asOf * 1000)`. The source and scenario still identify the original Codeforces report. Cached responses include a warning in evidence, meta.ageSeconds, meta.cacheReason and the X-Profile-Source header set to cached. Refresh without offline=1 when connectivity returns.

Only the latest successful report is saved alongside the first plan. The 24-hour limit controls display, not disk retention. The local files include learner data. Keep api/.cache private and out of Git. The synthetic demo always works independently.

### Team handoff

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
