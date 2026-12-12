# Adaptive practice engine

The synchronous `analyze(input)` export implements the team's [shared contract](../CONTRACT.md) in Node 22+. It makes no network calls, reads no user files and has no runtime dependencies. Calling it twice with identical input returns equivalent reports.

## First-submission practice

Repeated failures take priority. Otherwise, group the latest 100 rated practice tasks by topic and rating. A group qualifies when at least four of its latest five were solved and at least three required resubmission before acceptance. One difficult task counts only once. The most qualifying retries wins, with recency breaking ties. A learner advances after two first-try solves in three new tasks at that level. These are coaching heuristics. Submission history cannot reveal why a solution failed.

## Historical replay

Run `node engine/replay.mjs` from the project folder containing api and engine. It reads existing local baseline files and prints aggregate counts without handles. After the first 40 tasks, it makes a recommendation before each complete block of 20 new problems. It excludes earlier attempts whose recorded outcome came after the cutoff and checks for later practice at the recommended topic and exact difficulty. Missing matches are unobserved outcomes. Repeated windows from the same profile are correlated, and learners chose these problems independently. This is a coverage check, not a causal evaluation or an accuracy score.

## Integration

The named export `supportsLiveProfiles = true` enables the backend profile endpoint. It expects normalized records under the shared contract. New learners start with an introductory task up to rating 1200 when available. Unclassified attempts count in the statistics and do not define a practice topic.

Kartik can call the existing API import with a normalized snapshot for one learner.

```js
import { analyze } from '../engine/analyze.mjs'
const report = analyze({ handle, source, scenario, history, catalog })
```

- Order history oldest first. Supply one record per problem through first acceptance. Use the same primary topic and ID in both arrays. Keep the original tags when possible. The first record wins if a duplicate slips through.
- The API owns contest eligibility. Only send graded practice and completed contests. Withhold active virtual sessions, pending verdicts and unknown contest phases. Explicit active or non-finished flags trigger an additional exclusion here. The engine cannot verify unmarked records.
- Keep the original plan baseline fixed. Mark fresh attempts as `period: 'after'`. The optional flags `crossPeriod: true` and `comparable: false` exclude a record from matched comparisons and fresh checkpoints. The API should keep a before snapshot for crossover attempts.
- Preserve nulls for unknown ratings and retry spans. Inactivity for seven days is a proxy. A retry span may include breaks. One-shot solves have no measured retry span.

Debadrita can keep using `diagnosis`, `evidence`, `path`, `nodes`, `edges` and `comparison`. Each path has three ordered stages. An empty problems array means the catalog has no fresh exact match. Show the stage and describe the shortage. Do not fabricate links.

| Additional field | Interpretation |
| --- | --- |
| nodes[].bands | Difficulty and practice or contest breakdown |
| nodes[].confidence | Amount of recent evidence, independent of the score |
| edgeReasons | Teaching rationale for each directed edge |
| checks | Separate prerequisite counts and checkpoint decisions |
| target | Original topic, rating and mode |
| comparison | Progress on the initial practice gap, or the target if no prerequisite needs work |
| transfer | Performance on the original target under its original conditions |

## Why the plan changes

The graph has 13 starting topics and nine directed edges. Each concept has at most one direct prerequisite in this version. The engine treats other observed tags as independent topics. A suggested learning order is a hypothesis about preparation. A verdict alone cannot identify a specific misconception or establish whether help was used.

1. Compute raw totals for each topic and each exact topic, rating and mode combination. Estimate recent mastery as `round(100 * (wins + 1) / (n + 2))` using the last five distinct problems. Empty samples return null. The two extra observations smooth small samples toward 50. Retry time and count stay visible without penalizing a missing timer.
2. Flag a rated band after two or more failures and recent mastery below 50. Prefer a struggling descendant over its prerequisite as the target. Break ties by lower mastery, larger sample and lower rating. Without repeated difficulty, check the latest rated topic. Without rated evidence, start placement.
3. Walk toward foundations. Exclude rows carrying a downstream tag and bands harder than the goal. Prefer at least three samples, then practice data and the highest eligible rating. Below three attempts, prescribe a diagnostic. At 60 or higher, move past the prerequisite. Below 50, inspect its own prerequisite. Other results invite more practice.
4. On the latest three matched practice attempts, two or three solves advance the learner. One keeps the level. Zero lowers the checkpoint by 200, bounded at 800. A successful easier checkpoint returns the learner to the original level. The next report can reverse earlier decisions. The target ladder uses 100-point steps.
5. Select fresh tasks with the exact topic and rating, preferring fewer tags. Exclude observed IDs and duplicate recommendations across the full path. Later stages are conditional suggestions. Recompute after each new result.

## Reading the demo

| Synthetic history | First stage | Matched graph practice | Change |
| --- | --- | --- | --- |
| Baseline | Graphs 1200 | 1 of 5, no follow-up | Pending |
| Progress | Shortest paths 1300 | 1 of 5 to 3 of 3 | +80 percentage points |
| Struggle | Graphs 1000 | 1 of 5 to 0 of 3 | −20 percentage points |

The target stays shortest paths at 1400 in contest mode. Graph practice alone leaves transfer unmeasured. Compare matching topic, exact rating and mode. Delta uses unrounded proportions and is null when either side is empty. Treat fewer than three problems on either side as pending and fewer than ten as tentative. Wilson intervals describe the uncertainty of each proportion under a simple binomial model. Problem selection, repeated practice and changing difficulty can confound comparisons. This is descriptive evidence only. The thresholds are initial heuristics awaiting calibration on learner data.

## Verification

From the directory containing the shared tests, use Node's built-in test runner.

```sh
node --test shared/check.test.mjs engine/engine.test.mjs
```

The tests cover the loopback API, all three replay scenarios, independent evidence, the two-hop maths path, cold starts, unmatched samples, duplicates, missing data, recovery, later reversals and input immutability.

## Optional multi-platform integration

Keep the existing synchronous `analyze(input)` for Codeforces. The separate synchronous `analyzePlatforms(input)` accepts one or more normalized snapshots. This engine does not connect accounts or fetch submissions. Only the current Codeforces backend provides a live import. The following example uses synthetic data.

```js
import { analyzePlatforms, supportedPlatforms } from './engine/analyze.mjs'

const result = analyzePlatforms({
  platforms: ['leetcode', 'atcoder'],
  profiles: {
    leetcode: {
      handle: 'learner_1',
      history: [],
      catalog: [{ id: 'a', title: 'First exercise', topic: 'Array', difficulty: 'Easy', url: null }],
    },
    atcoder: {
      handle: 'learner_2',
      history: [],
      catalog: [{ id: 'a', title: 'Second exercise', topic: 'Implementation', rating: 180, url: null }],
    },
  },
})
console.log(result.queue.map(p => p.key)) // ['leetcode:a', 'atcoder:a']
```

### Platform picker and backend

- Offer checkboxes from `supportedPlatforms` in the order Codeforces, LeetCode, AtCoder and CodeChef. Use lowercase keys. Select at least one. Keep separate handles for each platform. Collect only selected profiles.
- Send one snapshot per selected platform. Omit a missing snapshot to surface it in `missingPlatforms`. A supplied empty history means a new learner and triggers placement. Unselected data is ignored. A missing snapshot never falls back to demo data.
- Each snapshot follows the shared history and catalog contracts with an optional scenario label. Send only completed or eligible practice problems. Keep the plan cutoff, original history, and assignments separately for each platform and handle. Supply stable IDs, canonical URLs and primary topics. A few tag aliases are normalized in platforms.mjs. Missing ratings remain unknown.
- Render the current recommendations from `queue`, interleaved in selection order. Display `platform` on every task and use `key` for uniqueness. Local `id` remains unchanged except for string conversion. A missing first-stage match stays visible in `reports[platform].path`. The queue never jumps over a prerequisite.
- Use `reports[platform]` for each three-stage plan, mastery, evidence, comparisons and transfer. The combined `topics` list sums counts only. Different platforms may contain similar exercises. No cross-site deduplication by statement is attempted.

### Difficulty conventions

| Key | Snapshot field | Planning units |
| --- | --- | --- |
| codeforces | Numeric problem rating | Existing Codeforces ladder |
| leetcode | difficulty or rating as Easy, Medium or Hard | One label per step, capped at Easy and Hard |
| atcoder | Numeric problem difficulty supplied by the adapter, or null | Nearest 100, floor 100. Initial placement up to 500 |
| codechef | Numeric problem difficulty supplied by the adapter, or null | Nearest 100, floor 100. Initial placement up to 900 |

AtCoder and CodeChef bands and initial placement ceilings are provisional coaching choices. They require validation with real learner data. Supply problem difficulty, never the user's contest rating. The original numeric input is retained as `nativeRating` on recommendations. For LeetCode, display the label in `rating`. There is no conversion between platforms.

Run all engine tests with `node --test engine/*.test.mjs` from holocron-ps1.
