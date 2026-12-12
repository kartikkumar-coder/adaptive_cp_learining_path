import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../shared/demo.mjs'
import { analyze, supportsLiveProfiles } from './analyze.mjs'
import { chainFor, relationships, topics } from './concepts.mjs'
import { summarize } from './metrics.mjs'

function data(topic, rating, wins, period = 'before', mode = 'practice', prefix = topic) {
  return Array.from(wins, (win, i) => ({
    id: prefix + '-' + period + '-' + i,
    topic,
    rating,
    mode,
    period,
    solved: win === '1',
    retries: 0,
    retryMinutes: null,
    unresolved7d: false,
  }))
}

function learner(history = [], catalog = []) {
  return { handle: 'anonymous', source: 'codeforces', scenario: 'live', history, catalog }
}

test('repeated retries trigger a first-try checkpoint, not a conceptual diagnosis', () => {
  const history = data('graphs',1200,'11111')
  history.slice(0,3).forEach(r => { r.retries = 1 })
  const baseline = analyze(learner(history))
  assert.equal(baseline.objective,'retry')
  assert.deepEqual(baseline.checks,[])
  assert.equal(baseline.comparison.before.firstTrySolves,2)
  const fresh = data('graphs',1200,'111','after')
  fresh.forEach(r => { r.retries = 1 })
  assert.equal(analyze(learner([...history,...fresh])).path[0].rating,1200)
  fresh[0].retries = fresh[1].retries = 0
  assert.equal(analyze(learner([...history,...fresh])).path[0].rating,1300)
  assert.equal(analyze(learner([...history,...data('shortest paths',1400,'000')])).objective,'gap')
})

test('one outlier, mixed levels or contest-only retries do not trigger the practice checkpoint', () => {
  const rows = data('math',900,'11111')
  rows[0].retries = 12
  assert.equal(analyze(learner(rows)).objective,'check')
  rows.forEach(r => { r.retries = 2 })
  rows[0].rating = 1000
  assert.equal(analyze(learner(rows)).objective,'check')
  rows.forEach(r => { r.mode = 'contest'; r.rating = 900 })
  assert.equal(analyze(learner(rows)).objective,'check')
})

test('all curriculum routes are acyclic, have reasons and include both endpoints', () => {
  for (const { from, to, reason } of relationships) {
    assert.ok(topics.includes(from) && topics.includes(to))
    assert.ok(chainFor(to).includes(from))
    assert.ok(reason.length > 15)
  }
  assert.throws(
    () =>
      chainFor('a', [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
      ]),
    /Cycle/,
  )
})

test('equal target failures yield different next steps when prerequisite evidence differs', () => {
  const weak = demo(),
    strong = demo()
  strong.history
    .filter((r) => r.topic === 'graphs')
    .forEach((r) => {
      r.solved = true
    })
  assert.equal(analyze(weak).path[0].topic, 'graphs')
  assert.equal(analyze(strong).path[0].topic, 'shortest paths')
  assert.deepEqual(analyze(strong).target, analyze(weak).target)
})

test('a second route uses math evidence without relying on profile labels', () => {
  const r = analyze(learner([...data('math', 900, '10000'), ...data('number theory', 1100, '000')]))
  assert.equal(r.target.topic, 'number theory')
  assert.equal(r.path[0].topic, 'math')
  assert.equal(r.path[0].rating, 900)
  assert.equal(r.comparison.before.attempted, 5)
  assert.doesNotMatch(r.diagnosis, /graph/i)
})

test('strong easier work narrows a suspected gap to a difficulty step', () => {
  const r = analyze(learner([
    ...data('math',900,'000'),
    ...data('combinatorics',1000,'1111','before','practice','easy'),
    ...data('combinatorics',1200,'000'),
    ...data('probabilities',1400,'0000'),
  ]))
  assert.equal(r.checks.length,1)
  assert.equal(r.checks[0].prior,'level')
  assert.equal(r.path[0].topic,'combinatorics')
  assert.match(r.diagnosis,/1000.*1200/)
})

test('contest failures alone trigger an untimed check and fresh success overrides them', () => {
  const history = [...data('graphs',1200,'000','before','contest'), ...data('shortest paths',1400,'0000')]
  const r = analyze(learner(history))
  assert.equal(r.checks[0].prior,'contestOnly')
  assert.match(r.path[0].reason,/untimed/)
  const advanced = analyze(learner([...history,...data('graphs',1200,'111','after')]))
  assert.equal(advanced.path[0].topic,'shortest paths')
})

test('a two-hop route checks the deepest supported gap first', () => {
  const r = analyze(
    learner([
      ...data('math', 900, '000'),
      ...data('combinatorics', 1100, '000'),
      ...data('probabilities', 1300, '000'),
    ]),
  )
  assert.equal(r.target.topic, 'probabilities')
  assert.deepEqual(
    r.path.map((p) => p.topic),
    ['math', 'combinatorics', 'probabilities'],
  )
  assert.equal(r.comparison.topic, 'math')
})

test('one of three stays, two advance, later evidence can reverse a decision', () => {
  const input = demo('progress')
  input.history.at(-1).solved = false
  assert.equal(analyze(input).path[0].topic, 'shortest paths')
  input.history.at(-2).solved = false
  assert.equal(analyze(input).path[0].rating, 1200)
  input.history.push(...data('graphs', 1200, '000', 'after'))
  assert.equal(analyze(input).path[0].rating, 1000)
  input.history.push(...data('graphs', 1000, '111', 'after', 'practice', 'easier'))
  assert.equal(analyze(input).path[0].rating, 1200)
})

test('an empty profile gets placement and no invented evidence', () => {
  const r = analyze(learner())
  assert.equal(r.path.length, 3)
  assert.match(r.diagnosis, /placement/)
  assert.equal(r.comparison.deltaPp, null)
  assert.ok(r.path.every((p) => p.problems.length === 0))
  assert.ok(r.nodes.every((n) => n.mastery === null && n.successPct === null))
})

test('unrated rows stay in the summary but never become placement failures', () => {
  const r = analyze(learner(data('strings', null, '000')))
  assert.equal(r.nodes.find((n) => n.topic === 'strings').attempted, 3)
  assert.match(r.diagnosis, /placement/)
  assert.equal(r.comparison.before.attempted, 0)
})

test('overlapping target tags cannot serve as independent evidence or diagnostics', () => {
  const x = demo()
  for (const r of [...x.history, ...x.catalog])
    if (r.topic === 'graphs') r.tags = ['graphs', 'shortest paths']
  const report = analyze(x)
  assert.equal(report.checks[0].prior, 'unknown')
  assert.equal(report.comparison.before.attempted, 0)
  assert.equal(report.path[0].problems.length, 0)
})

test('no evidence triggers a single diagnostic, not an asserted weakness', () => {
  const x = demo()
  x.history = x.history.filter((r) => r.topic === 'shortest paths')
  const r = analyze(x)
  assert.match(r.diagnosis, /diagnostic/)
  assert.equal(r.path[0].problems.length, 1)
  assert.equal(r.comparison.before.successPct, null)
})

test('difficulty, mode and crossover do not contaminate the comparison', () => {
  const input = demo('progress')
  input.history.push(
    ...data('graphs', 1300, '000', 'after', 'practice', 'harder'),
    ...data('graphs', 1200, '000', 'after', 'contest', 'contest'),
    { ...input.history[0], period: 'after', id: 'cross', crossPeriod: true },
    { ...input.history[0], period: 'after', id: 'omit', comparable: false },
  )
  const r = analyze(input)
  assert.equal(r.comparison.after.attempted, 3)
  assert.equal(r.comparison.after.successPct, 100)
  assert.equal(r.comparison.status, 'tentative')
  assert.equal(r.transfer.after.successPct, null)
  assert.equal(r.nodes.find((n) => n.topic === 'graphs').bands.length, 3)
})

test('low evidence, known retry spans, stale attempts and smoothing stay distinct', () => {
  const rows = data('math', 1000, '101')
  rows[0].retries = 2
  rows[0].retryMinutes = 14
  rows[1].unresolved7d = true
  const s = summarize(rows)
  assert.equal(s.meanRetryMinutes, 14)
  assert.equal(s.unresolved7d, 1)
  assert.equal(s.mastery, 60)
  assert.equal(s.successPct, 67)
  assert.equal(s.confidence, 'low')
  rows[0].retryMinutes = null
  assert.equal(summarize(rows).mastery, 60)
  assert.equal(summarize(rows).meanRetryMinutes, null)
  assert.equal(summarize(data('math', 1000, '0000011111')).mastery, 86)
})

test('ignores duplicate history, active tasks and repeated catalog IDs', () => {
  const x = demo()
  x.history.push(...x.history)
  x.catalog.unshift(
    { ...x.catalog[3], id: 'g0' },
    { ...x.catalog[3], phase: 'CODING', id: 'active' },
    { ...x.catalog[3], archived: false, id: 'blocked' },
    x.catalog[3],
  )
  const r = analyze(x)
  const ids = r.path.flatMap((p) => p.problems.map((item) => item.id))
  assert.equal(ids.length, new Set(ids).size)
  assert.ok(ids.every((id) => !['g0', 'active', 'blocked'].includes(id)))
  assert.equal(r.comparison.before.attempted, 5)
})

test('unsupported topics remain self-contained and the input is immutable', () => {
  const input = learner(data('strings', 900, '000'))
  const snapshot = structuredClone(input)
  const report = analyze(input)
  assert.equal(report.path[0].topic, 'strings')
  assert.deepEqual(report.checks, [])
  assert.deepEqual(input, snapshot)
  assert.deepEqual(analyze(input), report)
})

test('difficult graph attempts cannot establish a lower-level gap', () => {
  const rows = [...data('graphs', 1900, '000'), ...data('shortest paths', 1300, '000')]
  const report = analyze(learner(rows))
  assert.equal(report.checks[0].prior, 'unknown')
  assert.equal(report.comparison.before.attempted, 0)
})

test('completed target attempts are measured separately from prerequisite progress', () => {
  const input = demo('progress')
  input.history.push(...data('shortest paths', 1400, '110', 'after', 'contest', 'fresh'))
  const report = analyze(input)
  assert.equal(report.comparison.deltaPp, 80)
  assert.equal(report.transfer.deltaPp, 67)
  assert.equal(report.transfer.after.attempted, 3)
})

test('level changes rescore subsequent target practice', () => {
  const x = demo('progress')
  x.history.push(...data('shortest paths', 1300, '111', 'after', 'practice', 'intro'))
  assert.equal(analyze(x).path[0].rating, 1400)
  x.history.push(...data('shortest paths', 1400, '111', 'after', 'practice', 'transfer'))
  assert.equal(analyze(x).path[0].rating, 1500)
})

test('reassessment holds a partially completed target checkpoint at its current level', () => {
  const x = demo('progress')
  x.history.push(...data('shortest paths', 1400, '10', 'after', 'practice', 'new'))
  assert.equal(analyze(x).path[0].rating, 1400)
})

test('strong baseline keeps evaluation on the target and excludes practice from contest results', () => {
  const x = demo()
  x.history
    .filter((r) => r.topic === 'graphs')
    .forEach((r) => {
      r.solved = true
    })
  x.history.push(...data('shortest paths', 1400, '111', 'after', 'practice', 'new'))
  const r = analyze(x)
  assert.equal(r.comparison.topic, 'shortest paths')
  assert.equal(r.comparison.mode, 'contest')
  assert.equal(r.comparison.after.attempted, 0)
})

test('the engine does not turn a missing match into an unrelated recommendation', () => {
  const x = demo()
  x.catalog = x.catalog.filter((p) => p.topic !== 'graphs')
  const report = analyze(x)
  assert.deepEqual(report.path[0].problems, [])
  assert.ok(report.path[1].problems.length)
  assert.ok(report.evidence.some((line) => line.includes('no fresh problems')))
})

test('arbitrary handles and scenario labels have no effect on inference', () => {
  const a = demo('struggle')
  const b = { ...a, handle: 'other', scenario: 'progress', source: 'codeforces' }
  for (const key of ['diagnosis', 'comparison', 'path', 'target', 'nodes'])
    assert.deepEqual(analyze(a)[key], analyze(b)[key])
})

test('new learners can start with the easiest available introductory problem', () => {
  const task = {
    id: '1-A',
    title: 'Placement',
    topic: 'graphs',
    rating: 1200,
    tags: ['graphs'],
    url: 'https://codeforces.com/problemset/problem/1/A',
  }
  for (const history of [[], data('unclassified', 900, '00')]) {
    const input = learner(history, [task])
    const report = analyze(input)
    assert.equal(report.source, 'codeforces')
    assert.equal(report.scenario, 'live')
    assert.match(report.diagnosis, /placement/)
    assert.deepEqual(report.path[0].problems, [task])
    assert.equal(report.comparison.deltaPp, null)
    assert.equal(report.nodes.find((n) => n.topic === 'graphs').mastery, null)
  }
  assert.deepEqual(analyze(learner([], [{ ...task, rating: 3000 }])).path[0].problems, [])
})

test('fresh practice changes a new learner’s path without fabricating a baseline', () => {
  const fresh = data('implementation', 800, '110', 'after')
  const next = { id: '2-B', topic: 'implementation', title: 'Next', rating: 900, url: null }
  const report = analyze(learner(fresh, [next]))
  assert.deepEqual(report.path[0].problems, [next])
  assert.equal(report.comparison.before.attempted, 0)
  assert.equal(report.comparison.after.solved, 2)
  assert.equal(report.comparison.deltaPp, null)
})

test('the live profile gate opts into the pure synchronous contract', () => {
  assert.equal(supportsLiveProfiles, true)
  const input = learner(data('binary search', 1000, '001'))
  const snapshot = structuredClone(input)
  const result = analyze(input)
  assert.equal(result.then, undefined)
  assert.equal(result.handle, input.handle)
  assert.equal(result.target.topic, 'binary search')
  assert.deepEqual(input, snapshot)
})
