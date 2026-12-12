import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { analyze } from '../engine/analyze.mjs'
import { createApi } from './server.mjs'
import { normalize } from './normalize.mjs'
import { createProfiles } from './profiles.mjs'
import { createClient } from './codeforces.mjs'
import { demo } from '../shared/demo.mjs'

const now = 1800000000
function rows(wins, options = {}) {
  return [...wins].map((x, i) => ({
    id: (options.prefix ?? 'p') + i,
    topic: 'strings',
    rating: 1000,
    mode: 'practice',
    period: 'before',
    solved: x === '1',
    retries: 0,
    ...options,
  }))
}
function view(history, context = {}, catalog = []) {
  return analyze({ history, context, catalog, source: 'codeforces', handle: 'A', scenario: 'live' })
    .v3
}
async function dir(t) {
  const p = await mkdtemp(join(tmpdir(), 'v3-test-'))
  t.after(() => rm(p, { recursive: true, force: true }))
  return p
}
async function listen(t, options) {
  const api = createApi(options)
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve))
  t.after(() => api.close())
  return (path) => fetch('http://127.0.0.1:' + api.address().port + path)
}
test('twin comparison is synthetic, causal input is separate evidence, no live calls', async (t) => {
  const get = await listen(t, {
    client: {
      load() {
        throw Error('network')
      },
    },
  })
  const response = await get('/api/twins?minutes=30')
  const { learners, synthetic, comparison } = await response.json()
  assert.equal(synthetic, true)
  assert.deepEqual(
    learners.map((x) => x.source),
    ['synthetic', 'synthetic'],
  )
  assert.deepEqual(
    learners.map((x) => x.v3.profile.rating),
    [1350, 1350],
  )
  assert.deepEqual(comparison.targetSuccessPct, [0, 0])
  assert.deepEqual(comparison.prerequisiteSuccessPct, [20, 100])
  assert.deepEqual(comparison.causes, ['foundation', 'target'])
  assert.deepEqual(comparison.nextTopics, ['graphs', 'shortest paths'])
  assert.ok(
    learners.every((x) => x.v3.week.length === 7 && x.v3.week.every((d) => d.budgetMinutes === 30)),
  )
  for (const query of ['-1', '14', '241', '20.5', 'abc', '45&minutes=30'])
    assert.equal((await get('/api/twins?minutes=' + query)).status, 400)
})
test('profile uses observed days and attempts, no invented time, difficulty or rating', () => {
  const a = rows('11110'),
    b = rows('11000', { prefix: 'b', rating: 1200, mode: 'contest' })
  a[0].retries = 2
  a[0].retryMinutes = 30
  a[1].firstAt = now - 86400
  a[0].firstAt = now
  const { profile: p } = view([...a, ...b], { asOf: now, rating: 1120, maxRating: 1234 })
  assert.equal(p.rating, 1120)
  assert.equal(p.maxRating, 1234)
  assert.equal(p.firstTryPct, 50)
  assert.equal(p.averageRetries, 0.2)
  assert.equal(p.meanStudyMinutes, null)
  assert.equal(p.reportedAbandonments, null)
  assert.deepEqual(p.comfortable.levels, [1000])
  assert.deepEqual(p.challenging.levels, [1200])
  assert.equal(p.practice.solved, 4)
  assert.equal(p.contest.solved, 2)
  assert.deepEqual(p.weeklyActivity, [0, 0, 0, 2])
  assert.equal(p.trend.deltaPp, -40)
  const empty = view([]).profile
  for (const f of [
    'activeDays28',
    'weeklyActivity',
    'rating',
    'maxRating',
    'comfortable',
    'challenging',
    'firstTryPct',
    'averageRetries',
  ])
    assert.equal(empty[f], null)
})
test('diagnoses use matched evidence and include uncertainty and next action', () => {
  const checks = [
    ['contest', [...rows('111'), ...rows('000', { prefix: 'b', mode: 'contest' })]],
    ['difficulty', [...rows('111'), ...rows('000', { prefix: 'b', rating: 1300 })]],
    ['implementation', rows('000', { implementationErrors: 1 })],
    ['reliability', rows('11111', { retries: 1 })],
    ['regression', rows('111000')],
    ['insufficient', rows('0')],
  ]
  for (const [cause, data] of checks) {
    const f = view(data).findings.find((x) => x.cause === cause)
    assert.ok(
      f?.evidence.length &&
        f.alternatives.length &&
        f.intervention &&
        f.reassess &&
        f.hypothesis &&
        f.confidence,
      cause,
    )
  }
  assert.ok(!view(rows('000', { retries: 4 })).findings.some((f) => f.cause === 'implementation'))
})
test('matched progress controls for mode, duplicate IDs, small samples and truncation', () => {
  const before = rows('100', { retries: 2 })
  const after = rows('111', { prefix: 'a', period: 'after' })
  const data = [
    ...before,
    ...after,
    ...after,
    ...rows('000', { prefix: 'c', mode: 'contest', period: 'after' }),
    ...rows('000', { prefix: 'd', period: 'after', crossPeriod: true }),
  ]
  const { progress } = view(data)
  assert.equal(progress.matched.length, 1)
  assert.equal(progress.objective.deltaPp, 66.67)
  assert.equal(progress.objective.retryReduction, 2)
  assert.equal(progress.objective.firstTryDeltaPp, 100)
  assert.equal(progress.difficultyDelta, null)
  assert.equal(view(data, { truncated: true }).progress.objective.deltaPp, null)
  assert.equal(view([...before, after[0]]).progress.objective.deltaPp, null)
  const replay = analyze(demo('progress')).v3
  assert.equal(replay.progress.objective.deltaPp, 80)
  assert.equal(replay.progress.transfer.deltaPp, null)
})
test('a week scales with budget, respects measured times and does not reuse problems', () => {
  const catalog = Array.from({ length: 40 }, (_, i) => ({
    id: 'X' + i,
    rating: 1000,
    topic: 'strings',
  }))
  const history = rows('111')
  history.forEach((r, i) => (r.studyMinutes = 10 + i))
  const short = view(history, { minutes: 15 }, catalog).week,
    long = view(history, { minutes: 90 }, catalog).week
  assert.equal(short[0].problems.length, 1)
  assert.equal(long[0].problems.length, 3)
  assert.equal(long[0].estimatedMinutes, 33)
  assert.equal(view(rows('111'), {}, catalog).week[0].estimatedMinutes, null)
  const ids = long.flatMap((d) => d.problems.map((p) => p.id))
  assert.equal(new Set(ids).size, ids.length)
})
test('active rounds and future submissions excluded, actual error flags counted once', () => {
  const problem = { contestId: 1, index: 'A', tags: ['math'], rating: 900 }
  const sub = (id, verdict, at, problemRow = problem) => ({
    id,
    verdict,
    creationTimeSeconds: at,
    author: { participantType: 'PRACTICE' },
    problem: problemRow,
  })
  const data = {
    contests: [
      { id: 1, phase: 'FINISHED' },
      { id: 2, phase: 'FINISHED', startTimeSeconds: now, durationSeconds: 500 },
    ],
    problems: [problem, { ...problem, contestId: 2 }],
    submissions: [
      sub(1, 'COMPILATION_ERROR', now - 60),
      sub(1, 'COMPILATION_ERROR', now - 60),
      sub(2, 'OK', now + 1),
    ],
  }
  const result = normalize(data, now)
  assert.equal(result.history[0].implementationErrors, 1)
  assert.equal(result.history[0].solved, false)
  assert.equal(result.catalog.length, 0)
})
test('weekly work and first objective survive restarts and old solves never inflate follow-up', async (t) => {
  const planDir = await dir(t)
  let at = now
  const problems = Array.from({ length: 30 }, (_, i) => ({
    contestId: 1,
    index: 'A' + i,
    rating: 1000,
    tags: ['strings'],
    name: 'Test ' + i,
  }))
  const submissions = []
  const add = (i, verdict = 'OK') =>
    submissions.push({
      id: submissions.length + 1,
      creationTimeSeconds: at,
      problem: problems[i],
      author: { participantType: 'PRACTICE' },
      verdict,
    })
  add(0, 'WRONG_ANSWER')
  add(1)
  add(2)
  const client = {
    load: async () => ({ submissions, problems, contests: [{ id: 1, phase: 'FINISHED' }] }),
    ratings: async () => ({ rating: 920, maxRating: 1300 }),
  }
  const refresh = () =>
    createProfiles({ analyzeLive: analyze, client, planDir, now: () => at })('user', {
      minutes: 30,
    })
  const first = await refresh()
  assert.equal(first.v3.profile.rating, 920)
  const task = first.v3.week[0].problems[0]
  at += 100
  add(0)
  add(Number(task.id.split('A')[1]))
  const next = await refresh()
  assert.equal(next.v3.progress.objective.before.solved, 2)
  assert.equal(next.v3.progress.objective.after.solved, 1)
  assert.deepEqual(next.v3.week[0].completedIds, [task.id])
  assert.equal(next.v3.week[0].problems.length, 0)
  assert.equal(next.v3.snapshots.length, 2)
  assert.deepEqual((await refresh()).v3, next.v3)
  const offline = await createProfiles({ analyzeLive: analyze, client, planDir, now: () => at })(
    'user',
    { offline: true },
  )
  assert.deepEqual(offline.v3, next.v3)
})
test('refresh reuses finalized pages and rating metadata, invalidates changed boundaries', async () => {
  let time = 0,
    front = 4
  const calls = []
  const client = createClient({
    pageSize: 2,
    now: () => time,
    wait: async (ms) => (time += ms),
    fetchFn: async (url) => {
      const method = url.pathname.split('/').pop()
      const offset = Number(url.searchParams.get('from'))
      calls.push(method + offset)
      const result =
        method === 'user.info'
          ? [{ handle: 'abc', rating: 1020, maxRating: 1210 }]
          : method === 'user.status'
            ? (offset === 1 ? [front, 3] : [2]).map((id) => ({ id, verdict: 'OK' }))
            : method === 'contest.list'
              ? [{ id: 1 }]
              : { problems: [{ index: 'A' }] }
      return Response.json({ status: 'OK', result })
    },
  })
  await client.load('abc')
  await client.load('abc')
  assert.equal(calls.filter((s) => s === 'user.status3').length, 1)
  front = 5
  await client.load('abc')
  assert.equal(calls.filter((s) => s === 'user.status3').length, 2)
  assert.equal((await client.ratings('abc')).maxRating, 1210)
  await client.ratings('ABC')
  assert.equal(calls.filter((s) => s === 'user.info0').length, 1)
})

test('a lower fallback precedes optional stretch, and no revision skips an available match', () => {
  const catalog = [
    { id: 'e', topic: 'strings', rating: 900 },
    { id: 'h', topic: 'strings', rating: 1100 },
  ]
  const { week } = view(rows('111'), { minutes: 30 }, catalog)
  assert.equal(week[0].rating, 900)
  assert.equal(week[1].problems.length, 0)
  assert.equal(week[3].rating, 1100)
  assert.equal(week[3].problems[0].id, 'h')
})
test('multi-thousand submission history has one outcome per problem and finite statistics', () => {
  const problems = Array.from({ length: 3000 }, (_, i) => ({
    contestId: 1,
    index: String(i),
    rating: 900,
    tags: ['strings'],
  }))
  const submissions = problems.flatMap((problem, i) =>
    ['WRONG_ANSWER', 'RUNTIME_ERROR', 'OK'].map((verdict, j) => ({
      id: 3 * i + j,
      problem,
      verdict,
      creationTimeSeconds: now - 10000 + 3 * i + j,
      author: { participantType: 'PRACTICE' },
    })),
  )
  const { history } = normalize(
    { contests: [{ id: 1, phase: 'FINISHED' }], problems, submissions },
    now,
  )
  const { profile } = view(history, { asOf: now })
  assert.equal(profile.solved, 3000)
  assert.equal(profile.averageRetries, 2)
  assert.equal(profile.firstTryPct, 0)
})
test('repeated refresh with differing time budgets serializes independent plans', async (t) => {
  const planDir = await dir(t)
  const client = { load: async () => ({ problems: [], submissions: [], contests: [] }) }
  const load = createProfiles({ analyzeLive: analyze, client, planDir, now: () => now })
  const [a, b] = await Promise.all([load('x', { minutes: 30 }), load('X', { minutes: 90 })])
  assert.equal(a.v3.week[0].budgetMinutes, 30)
  assert.equal(b.v3.week[0].budgetMinutes, 90)
  assert.equal(b.v3.snapshots.length, 1)
})
test('a matched target needs new target results before claiming transfer', () => {
  const input = demo('progress')
  const goal = rows('111', {
    topic: 'shortest paths',
    rating: 1400,
    mode: 'contest',
    period: 'after',
    prefix: 'goal',
  })
  input.history.push(...goal)
  const x = analyze(input).v3.progress
  assert.equal(x.transfer.deltaPp, 100)
  assert.equal(x.objective.deltaPp, 80)
  assert.equal(x.transfer.after.attempted, 3)
})

test('implementation findings personalize revision without claiming a specific bug', () => {
  const v = view(rows('000', { implementationErrors: 1 }), {}, [itemForReview()])
  function itemForReview() {
    return { id: 'intro', topic: 'strings', rating: 900 }
  }
  assert.match(v.week[0].revision, /bounds/)
  assert.match(v.findings[0].hypothesis, /may/)
})

test('explicit abandonment stays separate from seven-day inactivity', () => {
  const history = rows('000', { unresolved7d: true })
  assert.equal(view(history).profile.reportedAbandonments, null)
  history[0].abandoned = true
  assert.equal(view(history).profile.reportedAbandonments, 1)
})
