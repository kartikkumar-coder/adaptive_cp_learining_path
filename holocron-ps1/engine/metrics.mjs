// Inputs are ordered oldest to newest. Unknown durations never become zeros.
export function stats(rows) {
  const attempted = rows.length
  const solved = rows.filter((r) => r.solved).length
  const spans = rows
    .filter((r) => r.solved && r.retries > 0)
    .map((r) => r.retryMinutes)
    .filter((n) => Number.isFinite(n) && n >= 0)
  return {
    attempted,
    solved,
    successPct: attempted ? Math.round((100 * solved) / attempted) : null,
    retries: rows.reduce((s, r) => s + (r.retries ?? 0), 0),
    unresolved7d: rows.filter((r) => !r.solved && r.unresolved7d).length,
    meanRetryMinutes: spans.length
      ? Math.round(spans.reduce((a, b) => a + b, 0) / spans.length)
      : null,
    timedRetries: spans.length,
    firstTrySolves: rows.filter((r) => r.solved && r.retries === 0).length,
  }
}

export function summarize(rows) {
  const recent = rows.slice(-5)
  const wins = recent.filter((r) => r.solved).length
  return {
    ...stats(rows),
    mastery: recent.length ? Math.round((100 * (wins + 1)) / (recent.length + 2)) : null,
    recentCount: recent.length,
    confidence: !recent.length ? 'unknown' : recent.length < 5 ? 'low' : 'moderate',
  }
}

export function bands(rows) {
  const buckets = new Map()
  for (const r of rows) {
    const key = JSON.stringify([r.topic, r.rating, r.mode])
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(r)
  }
  return Array.from(buckets.values(), (group) => {
    const { topic, rating, mode } = group[0]
    return { topic, rating, mode, ...summarize(group) }
  })
}

// Wilson score interval for the observed success fraction, expressed as percent.
function interval({ solved, attempted: n }) {
  if (!n) return null
  const p = solved / n,
    z = 1.96
  const centre = p + (z * z) / (2 * n)
  const radius = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return [centre - radius, centre + radius].map((x) => Math.round((100 * x) / (1 + (z * z) / n)))
}

export function compare(rows, topic, rating, mode) {
  const same = rows.filter(
    (r) =>
      r.topic === topic &&
      r.rating === rating &&
      r.mode === mode &&
      !r.crossPeriod &&
      r.comparable !== false,
  )
  const before = stats(same.filter((r) => r.period === 'before'))
  const after = stats(same.filter((r) => r.period === 'after'))
  const smaller = Math.min(before.attempted, after.attempted)
  return {
    topic,
    rating,
    mode,
    before,
    after,
    deltaPp: smaller
      ? Math.round(100 * (after.solved / after.attempted - before.solved / before.attempted))
      : null,
    status: smaller < 3 ? 'pending' : smaller < 10 ? 'tentative' : 'descriptive',
    beforeRange95: interval(before),
    afterRange95: interval(after),
  }
}
