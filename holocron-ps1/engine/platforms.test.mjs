import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, analyzePlatforms, supportedPlatforms } from './analyze.mjs'
import { demo } from '../shared/demo.mjs'

const item = (id, rating, topic = 'implementation') => ({
  id,
  rating,
  topic,
  title: 'Exercise ' + id,
  url: null,
})
const history = (rating, wins, period = 'before', topic = 'implementation') =>
  [...wins].map((v, i) => ({
    ...item(period + i, rating, topic),
    mode: 'practice',
    period,
    solved: v === '1',
    retries: 0,
    retryMinutes: null,
    unresolved7d: false,
  }))

test('single-platform Codeforces plans keep their legacy behavior', () => {
  const x = demo('progress')
  const out = analyzePlatforms({ platforms: ['codeforces'], profiles: { codeforces: x } })
  assert.deepEqual(out.reports.codeforces.comparison, analyze(x).comparison)
  assert.deepEqual(
    out.queue.map((p) => p.id),
    analyze(x).path[0].problems.map((p) => p.id),
  )
})

test('all four platforms share a queue without ID collisions or input mutations', () => {
  const profiles = Object.fromEntries(
    supportedPlatforms.map((p, i) => [
      p,
      {
        handle: 'name' + i,
        history: [],
        catalog: ['x', 'y', 'z'].map((id) => item(id, [800, 'Easy', 103, 525][i])),
      },
    ]),
  )
  const original = structuredClone(profiles)
  const out = analyzePlatforms({ platforms: supportedPlatforms, profiles })
  assert.deepEqual(
    out.queue.map((p) => p.key),
    supportedPlatforms.map((p) => p + ':x'),
  )
  assert.deepEqual(
    out.queue.map((p) => p.rating),
    [800, 'Easy', 100, 500],
  )
  assert.equal(out.queue[2].nativeRating, 103)
  assert.deepEqual(profiles, original)
})

test('only selected profiles count, missing snapshots differ from new learners', () => {
  const out = analyzePlatforms({
    platforms: ['leetcode', 'atcoder', 'leetcode'],
    profiles: { codeforces: demo(), leetcode: { catalog: [item('one', 'Easy')] } },
  })
  assert.deepEqual(out.platforms, ['leetcode', 'atcoder'])
  assert.deepEqual(out.missingPlatforms, ['atcoder'])
  assert.deepEqual(Object.keys(out.reports), ['leetcode'])
  assert.deepEqual(out.topics, [])
  assert.equal(out.queue[0].rating, 'Easy')
})

test('a successful Easy checkpoint advances only LeetCode, with matching comparisons', () => {
  const out = analyzePlatforms({
    platforms: ['leetcode', 'codechef'],
    profiles: {
      leetcode: {
        history: [...history('easy', '000'), ...history('Easy', '110', 'after')],
        catalog: [{ ...item(1, null), difficulty: 'Medium' }, item(2, 'Hard')],
      },
      codechef: {
        history: [...history(950, '000'), ...history(990, '000', 'after')],
        catalog: [item(1, 810)],
      },
    },
  })
  assert.deepEqual(
    out.queue.map((p) => p.rating),
    ['Medium', 800],
  )
  assert.equal(out.reports.leetcode.comparison.rating, 'Easy')
  assert.equal(out.reports.leetcode.comparison.deltaPp, 67)
  assert.equal(out.reports.codechef.comparison.deltaPp, 0)
  assert.equal(out.topics[0].attempted, 12)
  assert.equal(out.topics[0].solved, 2)
})

test('AtCoder tags, ungraded attempts and finished-only catalog rules', () => {
  const out = analyzePlatforms({
    platforms: ['atcoder'],
    profiles: {
      atcoder: {
        history: [
          ...history(380, '000', 'before', 'Shortest Path'),
          ...history(null, '0', 'after', 'Graph'),
        ],
        catalog: [
          item('before0', 200, 'Graph'),
          { ...item('a', 200, 'Graph'), active: true },
          { ...item('b', 200, 'Graph'), tags: ['Graph', 'Shortest Path'] },
          item('c', 200, 'Graph'),
        ],
      },
    },
  })
  assert.equal(out.reports.atcoder.target.topic, 'shortest paths')
  assert.equal(out.reports.atcoder.checks[0].prior, 'unknown')
  assert.deepEqual(
    out.queue.map((p) => p.key),
    ['atcoder:c'],
  )
})

test('one platform cannot hide another platform’s fresh problem', () => {
  const out = analyzePlatforms({
    platforms: ['leetcode', 'codechef'],
    profiles: {
      leetcode: {
        history: history('Easy', '1'),
        catalog: [item('before0', 'Easy'), item('new', 'Easy')],
      },
      codechef: { catalog: [item('before0', 500)] },
    },
  })
  assert.deepEqual(
    out.queue.map((p) => p.key),
    ['leetcode:new', 'codechef:before0'],
  )
})

test('reject unsupported, empty and mislabeled selections', () => {
  for (const platforms of [[], ['unknown'], null])
    assert.throws(() => analyzePlatforms({ platforms }), TypeError)
  assert.throws(
    () =>
      analyzePlatforms({
        platforms: ['atcoder'],
        profiles: {
          atcoder: {
            catalog: [{ ...item('A', 100), platform: 'leetcode' }],
          },
        },
      }),
    /platform must match/,
  )
})
