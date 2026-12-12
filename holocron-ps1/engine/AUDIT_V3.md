# Problem statement 1 • Implementation audit

Baseline 296f0ba, after the frontend and API merges. The original 42 tests passed through the Vite proxy before edits. Scope is the seven expected capabilities in HOLOCRON PS.pdf, page one. “Complete” denotes implemented behavior for supported data. It does not imply a calibrated model or proven educational efficacy.

| Expected capability | Baseline | Evidence and V3 changes | V3 status |
| --- | --- | --- | --- |
| Multidimensional performance | Partial | Existing bands, success, retries, retry span and seven-day inactivity. Added current and peak ratings, first-try rates, UTC activity, trend, practice versus contest summaries and difficulty ranges. Explicit study time and abandonment annotations are supported by the engine. | Partial for live profiles. Codeforces does not provide measured study duration or intent. |
| Concept dependency graph | Complete | Preserved 13 built-in nodes, nine teaching edges, rationales and cycle tests. Unknown observed topics remain independent. | Complete within this curated graph. |
| Weakness and prerequisite detection | Partial | Existing independent prerequisite checks now accompany structured hypotheses, comparison groups, confidence, competing explanations and reassessment rules. | Complete as a heuristic diagnostic. |
| Adaptive learning paths | Partial | Retained three-stage checkpoint logic. Added a seven-slot plan with budget adjustment and durable completion records. | Complete for observed attempts. |
| Performance-based recommendations | Complete | Kept unseen task selection and reason strings. Added daily objectives, bounded substitutions and explicit revision activities when the catalog runs out. | Complete for eligible catalog entries. |
| Mastery tracking | Partial | Preserved smoothed last-five mastery by topic and band. Added historical snapshots of profile totals and changes in matched topic performance. | Complete for observed history. |
| Learning effectiveness | Partial | Extended frozen baseline and first objective tracking with first-try change, retry reduction, median solved difficulty, separate advanced transfer, sample gates and truncated-data handling. | Complete as descriptive evaluation only. |

## Interpreting intelligence

The planner uses deterministic decision rules. Each problem has one primary topic. A prerequisite is assessed on separate tasks without downstream tags. A wrong answer alone cannot identify a misconception. Findings can coexist. In order, the engine checks the unresolved foundation, a contest gap of at least 30 points at the same rating, a drop from at least 70% to at most 40% across difficulty bands in the same mode, a loss from at least two solves out of three to zero out of three, three distinct tasks with compilation or runtime errors, and high eventual success with low first-try reliability. The latter requires five tasks, 75% eventual success and under 50% first-try accuracy. The matched contest and difficulty checks require three attempts per group. Other cases receive a direct check or insufficient-evidence finding. Confidence is low below five supporting observations, moderate otherwise. These thresholds are uncalibrated.

The weekly schedule follows path stages for three, two and two slots. At the requested level it prefers fresh, narrowly tagged exercises. It may step down by at most 200, or on later target stages move up 100 if there is a prior solve at or above the requested level. Otherwise it prescribes revision. Day numbers are slots, not automatic calendar resets. The original objective stays separate from the evolving plan. An old task solved later can affect current mastery, but cannot enter the fresh impact sample.

## Operational boundaries

The backend filters to finished contests and excludes visible ongoing virtual rounds. It cannot detect an unreported private virtual session, verify unaided work, or guarantee that a cached offline report reflects later activity. It does not serve contest hints, solutions or source code. Only Codeforces imports live data. The optional V2 multi-platform snapshot functions are preserved separately and do not import accounts.

Metadata caches, the sequential rate limiter and a 24-hour offline fallback remain in place. Refresh always reads the newest submission page. A bounded cache can reuse finalized older pages for two minutes when the first page IDs are unchanged. Older rejudgments can therefore lag. This server is intended for local use. No external AI service is required.

## Reproduction

From holocron-ps1 use Node 22+ and run `node --test engine/*.test.mjs api/*.test.mjs shared/*.test.mjs`. Set HOLOCRON_WEB_URL to the local Vite origin to include its optional proxy check. The existing web launcher enumerates a subset, so also run this globbed suite. Visit /api/twins?minutes=45 and compare v3.findings, path and v3.week. The two learners differ in independent graph outcomes. Neither the learner label nor scenario selects a path.
