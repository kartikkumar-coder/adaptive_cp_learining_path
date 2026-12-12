import { chainFor } from './concepts.mjs'
import { summarize } from './metrics.mjs'

export function groups(rows, key) {
  const map = new Map()
  for (const r of rows) {
    const k = key(r)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(r)
  }
  return map
}
export const rated = (r) => Number.isFinite(r.rating) && r.rating > 0
const round = (n) => Math.round(n * 100) / 100
const ratio = (n, d) => (d ? round((100 * n) / d) : null)
export function rates(rows) {
  const attempted = rows.length
  const wins = rows.filter((r) => r.solved)
  const levels = wins
    .filter(rated)
    .map((r) => r.rating)
    .sort((a, b) => a - b)
  const n = levels.length
  return {
    attempted,
    solved: wins.length,
    successPct: ratio(wins.length, attempted),
    firstTryPct: rows.some((r) => !Number.isInteger(r.retries))
      ? null
      : ratio(wins.filter((r) => r.retries === 0).length, attempted),
    averageRetries:
      attempted && rows.every((r) => Number.isInteger(r.retries))
        ? round(rows.reduce((s, r) => s + r.retries, 0) / attempted)
        : null,
    medianSolvedRating: n
      ? (levels[Math.floor((n - 1) / 2)] + levels[Math.floor(n / 2)]) / 2
      : null,
  }
}
function range(levels) {
  return levels.length ? { min: levels[0], max: levels.at(-1), levels } : null
}
export function buildProfile(rows, { rating, maxRating, asOf, truncated }) {
  const topics = Array.from(
    groups(rows, (r) => r.topic),
    ([topic, items]) => {
      const { mastery } = summarize(items)
      const state =
        items.length < 3 || topic === 'unclassified'
          ? 'unknown'
          : mastery >= 70
            ? 'strong'
            : mastery < 45
              ? 'weak'
              : 'mixed'
      return { topic, ...rates(items), mastery, state }
    },
  )
  const difficulty = Array.from(
    groups(rows.filter(rated), (r) => r.rating),
    ([rating, items]) => ({ rating, ...rates(items) }),
  ).sort((a, b) => a.rating - b.rating)
  const supported = difficulty.filter((b) => b.attempted >= 5)
  const dates = new Set(
    rows
      .flatMap((r) => r.activityDays ?? [r.firstAt])
      .filter((t) => Number.isFinite(t) && t <= asOf)
      .map((t) => Math.floor(t / 86400)),
  )
  const weeklyActivity = dates.size && Number.isFinite(asOf) ? [0, 0, 0, 0] : null
  if (weeklyActivity)
    for (const d of dates) {
      const age = Math.floor(asOf / 86400) - d
      if (age >= 0 && age < 28) weeklyActivity[3 - Math.floor(age / 7)]++
    }
  const mid = Math.floor(rows.length / 2)
  const earlier = rates(rows.slice(0, mid)),
    recent = rates(rows.slice(mid))
  const timed = rows.filter(
    (r) => r.solved && Number.isFinite(r.studyMinutes) && r.studyMinutes > 0,
  )
  const marked = rows.filter((r) => typeof r.abandoned === 'boolean')
  return {
    ...rates(rows),
    measuredSolves: timed.length,
    meanStudyMinutes: timed.length
      ? round(timed.reduce((n, r) => n + r.studyMinutes, 0) / timed.length)
      : null,
    reportedAbandonments: marked.length
      ? marked.filter((r) => r.abandoned && !r.solved).length
      : null,
    rating: Number.isFinite(rating) ? rating : null,
    maxRating: Number.isFinite(maxRating) ? maxRating : null,
    topics,
    difficulty,
    practice: rates(rows.filter((r) => r.mode === 'practice')),
    contest: rates(rows.filter((r) => r.mode === 'contest')),
    comfortable: range(supported.filter((b) => b.successPct >= 70).map((b) => b.rating)),
    challenging: range(
      supported.filter((b) => b.successPct >= 30 && b.successPct < 70).map((b) => b.rating),
    ),
    activeDays28: weeklyActivity?.reduce((a, b) => a + b, 0) ?? null,
    weeklyActivity,
    trend: {
      earlier,
      recent,
      deltaPp: !truncated && mid >= 3 ? round(recent.successPct - earlier.successPct) : null,
    },
  }
}

const key = (r) => JSON.stringify([r.topic, r.rating, r.mode])
function change(band, old, newer, truncated) {
  const before = rates(old),
    after = rates(newer)
  const n = Math.min(before.attempted, after.attempted)
  const status = truncated ? 'truncated' : n < 3 ? 'pending' : n < 10 ? 'tentative' : 'descriptive'
  const diff = (a, b) => (!truncated && n >= 3 && a != null && b != null ? round(a - b) : null)
  const { topic, rating, mode } = band
  return {
    topic,
    rating,
    mode,
    before,
    after,
    status,
    deltaPp: diff(after.successPct, before.successPct),
    firstTryDeltaPp: diff(after.firstTryPct, before.firstTryPct),
    retryReduction: diff(before.averageRetries, after.averageRetries),
  }
}

export function evaluate(baseline, fresh, objective, goal, truncated = false) {
  const valid = (r) =>
    !r.crossPeriod && r.comparable !== false && r.topic !== 'unclassified' && rated(r)
  const old = baseline.filter(valid)
  const priorIds = new Set(baseline.map((r) => r.id))
  const newer = fresh.filter((r) => valid(r) && !priorIds.has(r.id))
  const a = groups(old, key),
    b = groups(newer, key)
  const get = (band, filter = () => true) =>
    change(
      band,
      (a.get(key(band)) ?? []).filter(filter),
      (b.get(key(band)) ?? []).filter(filter),
      truncated,
    )
  const matched = Array.from(a)
    .filter(([id]) => b.has(id))
    .map(([, list]) => get(list[0]))
  const before = rates(old),
    after = rates(newer)
  const enough = (list) => list.filter((r) => r.solved).length >= 3
  const chain = chainFor(goal.topic)
  const downstream = chain.slice(chain.indexOf(objective.topic) + 1)
  return {
    before,
    after,
    matched,
    objective: get(objective, (r) => !downstream.some((t) => r.tags?.includes(t))),
    transfer: get(goal),
    truncated,
    difficultyDelta:
      !truncated && enough(old) && enough(newer)
        ? after.medianSolvedRating - before.medianSolvedRating
        : null,
  }
}
