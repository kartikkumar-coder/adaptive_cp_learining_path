# Holocron • API contract V3

From holocron-ps1 run `node api/server.mjs`. Use the existing /api proxy. All requests are GET without a body. All responses are JSON, Cache-Control no-store. Times are Unix seconds. Rates are percentages (0–100), pp means percentage points. Render plain strings as text. Keep zero distinct from null.

| URL | 200 response |
| --- | --- |
| /api/health | {"status":"ok","liveEngine":true,"scenarios":["baseline","progress","struggle"]} |
| / or /api/demo?scenario=baseline&minutes=60 | Report. Also accepts progress and struggle. Default baseline. Offline synthetic replay. |
| /api/profile?handle=NAME&minutes=60&offline=0 | Report with meta. One handle, 1–24 ASCII letters, digits, underscore, dot or hyphen with at least one alphanumeric. offline=1 reads the last valid local report within 24 hours. |
| /api/twins?minutes=60 | Twins. Synthetic only, no network or persistence. |

minutes is optional on reports and twins. Integer 15–240, default 60. A cached offline report preserves the saved budget. X-Profile-Source is live or cached. Older cached reports can lack v3. Keep the existing V1 UI usable. The twins envelope has no top-level path, so use a separate fetch helper. No credentials required. Only Codeforces is live.

## Response types

~~~ts
type N = number | null
type Mode = "practice" | "contest"
type Band = {topic:string;rating:N;mode:Mode}
type Problem = {id:string;topic:string;title:string;rating:N;url:string|null;tags?:string[]}
type Stats = {attempted:number;solved:number;successPct:N;retries:number;unresolved7d:number;
  meanRetryMinutes:N;timedRetries:number;firstTrySolves:number}
type Summary = Stats & {mastery:N;recentCount:number;confidence:"unknown"|"low"|"moderate"}
type NodeStats = Summary & {topic:string;bands:(Band & Summary)[]}
type Comparison = Band & {before:Stats;after:Stats;deltaPp:N;status:"pending"|"tentative"|"descriptive";
  beforeRange95:number[]|null;afterRange95:number[]|null}
type Stage = {topic:string;rating:number;reason:string;problems:Problem[]}
type Check = Band & {prior:string;result:string;ready:boolean;fresh:number;attempted:number;solved:number;lastThreeSolved:number}
type Counts = {attempted:number;solved:number;successPct:N}
type Meta = {cutoff:number;asOf:number;stale:boolean;ageSeconds?:number;cacheReason?:number|"offline";
  truncated:boolean;submissions:number;distinctProblems:number;eligibleProblems:number;
  assignedIds:string[];assignedAttempted:number;followUp:number;snapshotWriteFailed?:boolean;
  firstPlanComparison:(Band & {before:Counts;after:Counts;assigned:Counts;deltaPp:N})|null}
type Report = {handle:string;source:"codeforces"|"synthetic";scenario:string;meta?:Meta;
  nodes:NodeStats[];edges:[string,string][];edgeReasons:{from:string;to:string;reason:string}[];
  diagnosis:string;evidence:string[];path:Stage[];comparison:Comparison;transfer:Comparison;
  target:Band;checks:Check[];v3:Insights}
type Rates = Counts & {firstTryPct:N;averageRetries:N;medianSolvedRating:N}
type Range = {min:number;max:number;levels:number[]}
type Profile = Rates & {rating:N;maxRating:N;measuredSolves:number;meanStudyMinutes:N;reportedAbandonments:N;topics:(Rates & {topic:string;mastery:N;state:"strong"|"weak"|"mixed"|"unknown"})[];
  difficulty:(Rates & {rating:number})[];practice:Rates;contest:Rates;
  comfortable:Range|null;challenging:Range|null;activeDays28:N;weeklyActivity:number[]|null;
  trend:{earlier:Rates;recent:Rates;deltaPp:N}}
type Cause = "foundation"|"difficulty"|"implementation"|"contest"|"regression"|"reliability"|"insufficient"|"target"
type Finding = {cause:Cause;observed:string;hypothesis:string;evidence:string[];
  confidence:"low"|"moderate";alternatives:string[];intervention:string;reassess:string}
type Day = {day:number;objective:string;topics:string[];prerequisite:string|null;rating:number;
  problems:Problem[];completedIds:string[];budgetMinutes:number;estimatedMinutes:N;
  successCriteria:string;reason:string;revision:string}
type Change = Band & {before:Rates;after:Rates;deltaPp:N;firstTryDeltaPp:N;retryReduction:N;
  status:"pending"|"tentative"|"descriptive"|"truncated"}
type Progress = {matched:Change[];objective:Change;transfer:Change;
  before:Rates;after:Rates;difficultyDelta:N;truncated:boolean}
type Snapshot = {asOf:number;attempted:number;solved:number;firstTryPct:N;rating:N;truncated:boolean}
type Insights = {profile:Profile;findings:Finding[];week:Day[];progress:Progress;snapshots:Snapshot[]}
type Twins = {synthetic:true;learners:[Report,Report];comparison:{rating:number;target:string;
  targetSuccessPct:N[];prerequisiteSuccessPct:N[];causes:Cause[];nextTopics:string[];explanation:string}}
~~~

## Rendering and missing data

- Read v3.profile, v3.findings[0], v3.week and v3.progress. Treat every finding as a hypothesis. successPct and firstTryPct use all distinct attempts. averageRetries counts additional submissions per task. Null denotes unknown or insufficient data. Never infer solve time from execution time. Mean retry span includes breaks. unresolved7d measures inactivity only.
- rating and maxRating are optional Codeforces measurements or explicitly fictional twin ratings. Each range lists only supported levels. weeklyActivity lists active UTC days in four consecutive seven-day windows, oldest first. trend compares chronological halves. Mastery uses up to five recent problems.
- Day numbers are practice slots, independent of calendar dates. problems lists fresh tasks only. Keep completedIds visible separately. Show a revision day if no match exists. budgetMinutes is a time box. estimatedMinutes stays null without measured study durations. No demo task has a real link.
- Match topic, exact rating and mode before interpreting change. objective tracks the original intervention, transfer the original advanced goal. Positive retryReduction means fewer retries. difficultyDelta compares median solved ratings across periods and is descriptive. Suppress V3 changes for truncated imports or fewer than three attempts per side. Legacy comparison may show a small-sample change. Always show denominators.
- Show meta.stale and meta.asOf prominently when cached. Use meta.truncated to qualify totals. A saved baseline and completed IDs are local to this server. Synthetic scenarios never substitute for live handles.

## Examples

GET /api/health
~~~json
{"status":"ok","liveEngine":true,"scenarios":["baseline","progress","struggle"]}
~~~

GET /api/profile?handle=
~~~json
{"error":"Enter one Codeforces handle using letters, digits, dots, hyphens or underscores."}
~~~

All non-2xx responses use {"error":"message"}. 400 invalid input, 404 missing route, handle or cache, 405 method, 422 no placement, 429 upstream throttle, 500 engine or storage failure, 501 missing live engine, 502 invalid import or output, 503 busy or unavailable, 504 timeout. Transient upstream failures can return a labeled saved report with HTTP 200.

## Twin and progress examples for Gemini

The following is the full comparison object from GET /api/twins. Use the actual reports in learners for the cards. Never branch on a learner name. A complete offline response is included in [examples/twins.json](examples/twins.json).

~~~json
{"rating":1350,"target":"shortest paths","targetSuccessPct":[0,0],"prerequisiteSuccessPct":[20,100],"causes":["foundation","target"],"nextTopics":["graphs","shortest paths"],"explanation":"synthetic_A solved 20% of independent graphs tasks. First stage: graphs at 1200. synthetic_B solved 100% of independent graphs tasks. First stage: shortest paths at 1300."}
~~~

For GET /api/demo?scenario=progress the frozen graph checkpoint has 1/5 before and 3/3 after, a tentative +80 pp. Transfer remains pending. For the synthetic struggle replay it is −20 pp. Render missing measurements as “Not enough evidence”. Keep the synthetic badge on all demos, including twins.

## Measurement and storage rules

1. Existing stats and paths retain the [V1 meanings](../CONTRACT.md). A band matches primary topic, mode and exact rating. node.mastery smooths the last five outcomes. confidence is an evidence-size label. checks record the independent prior, latest result and fresh count. Paths, weeks and reports can have empty problem arrays. Blank evidence is never a 0% success rate.
2. Current and peak ratings use Codeforces user.info, cached five minutes. A failed optional lookup yields null. Levels need five attempts. Comfortable means at least 70% solved, challenging means at least 30% but below 70%. Ranges may be discontinuous. Topic states need three attempts and a classified topic. Strong starts at mastery 70, weak is below 45 and mixed covers the rest. Prerequisite thresholds are separate.
3. First-try accuracy counts accepted first submissions divided by all attempted problems. The earlier half of history has floor(n/2) distinct problems, ordered by first judged submission. Its contrast with the remaining half is descriptive and suppressed for small or truncated samples. Activity counts UTC dates of graded submissions through first acceptance. No timestamp evidence yields null.
4. The engine accepts optional positive studyMinutes on solved history records and Boolean abandoned annotations. measuredSolves and meanStudyMinutes count and average measured solves. reportedAbandonments counts explicitly marked unsolved tasks or returns null without annotations. Codeforces supplies neither. For three or more measured solves at a matching topic and level, estimatedMinutes uses median minutes times task count, rounded. The default per-day maximum is floor(minutes / 30) bounded to 1–4. The budget is a planning heuristic.
5. The original intervention and advanced goal are saved independently on first load. Progress uses distinct fresh attempts only, including unassigned problems, excluding cross-period updates. Active assignments and completed IDs persist. A completed day has completedIds and no new problems. The weekly list is an adaptive schedule, separate from the original three-stage meta.assignedIds. Progress snapshots record changes to counts, first-try accuracy, rating or truncation. A later solve of an old problem updates current stats only.
6. V3 progress status uses the smaller matched sample. Below 3 is pending, 3–9 tentative, 10+ descriptive. A truncated import overrides these labels. difficultyDelta needs three rated solves in each period. Raw rates and medians may still be shown with their sample sizes. A rise in median difficulty alone cannot demonstrate learning. Unrated and unclassified records are excluded from V3 matched evaluation. Older saved plans lacking an advanced goal fall back to the current target.
7. The API stores the first plan, a training journal and the latest report in api/.cache/plans. Keep the directory private and run one server process per directory. The offline age limit does not delete local history. Profile responses are not an authentication mechanism. Do not expose this local server publicly without additional access controls.
