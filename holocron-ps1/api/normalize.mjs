const graded = new Set([
  'OK',
  'WRONG_ANSWER',
  'COMPILATION_ERROR',
  'RUNTIME_ERROR',
  'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED',
  'IDLENESS_LIMIT_EXCEEDED',
  'PARTIAL',
  'CHALLENGED',
])
const topics = [
  'shortest paths',
  'number theory',
  'two pointers',
  'binary search',
  'data structures',
  'dp',
  'dfs and similar',
  'graphs',
  'math',
  'implementation',
]

function problemInfo(p) {
  if (
    !Number.isSafeInteger(p?.contestId) ||
    p.contestId <= 0 ||
    typeof p.index !== 'string' ||
    !/^[A-Za-z0-9]+$/.test(p.index) ||
    (p.type && p.type !== 'PROGRAMMING')
  )
    return null
  const tags = Array.isArray(p.tags) ? p.tags.filter((t) => typeof t === 'string') : []
  return {
    id: p.contestId + '-' + p.index,
    topic:
      topics.find((t) => tags.includes(t)) ??
      tags.find((t) => !t.startsWith('*')) ??
      'unclassified',
    tags,
    rating: Number.isFinite(p.rating) && p.rating > 0 ? p.rating : null,
    title: p.name || p.index,
    url: 'https://codeforces.com/problemset/problem/' + p.contestId + '/' + p.index,
  }
}

function virtualEnded(s, contest, now) {
  const start =
    s.author.startTimeSeconds ??
    (Number.isFinite(s.relativeTimeSeconds) && s.relativeTimeSeconds >= 0
      ? s.creationTimeSeconds - s.relativeTimeSeconds
      : null)
  return (
    Number.isFinite(start) &&
    start > 0 &&
    contest.durationSeconds > 0 &&
    start + contest.durationSeconds <= now
  )
}

// All times are Unix seconds. The first judged attempt determines mode and period.
export function normalize({ submissions, contests, problems }, now, cutoff = now) {
  const finished = new Map(
    contests
      .filter(
        (c) =>
          c.phase === 'FINISHED' &&
          !(
            Number.isFinite(c.startTimeSeconds) &&
            Number.isFinite(c.durationSeconds) &&
            c.startTimeSeconds + c.durationSeconds > now
          ),
      )
      .map((c) => [c.id, c]),
  )
  const ordered = [...new Map(submissions.map((s) => [s.id, s])).values()]
    .filter((s) => Number.isFinite(s.creationTimeSeconds) && s.creationTimeSeconds <= now)
    .sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds || a.id - b.id)
  const blocked = new Set()
  for (const s of ordered) {
    const id = s.problem?.contestId
    if (
      finished.has(id) &&
      s.author?.participantType === 'VIRTUAL' &&
      !virtualEnded(s, finished.get(id), now)
    ) {
      blocked.add(id)
    }
  }

  const pool = new Map()
  for (const p of problems) {
    if (p.tags?.includes('*special') || !finished.has(p.contestId) || blocked.has(p.contestId))
      continue
    const info = problemInfo(p)
    if (info && info.rating !== null && info.topic !== 'unclassified') pool.set(info.id, info)
  }
  const seen = new Set()
  const groups = new Map()
  for (const s of ordered) {
    const contestId = s.problem?.contestId
    if (!finished.has(contestId) || blocked.has(contestId)) continue
    if (s.contestId != null && s.contestId !== contestId) continue
    const info = problemInfo(s.problem)
    if (!info) continue
    seen.add(info.id)
    const kind = s.author?.participantType
    if (
      !graded.has(s.verdict) ||
      !['PRACTICE', 'VIRTUAL', 'CONTESTANT', 'OUT_OF_COMPETITION'].includes(kind)
    )
      continue
    let row = groups.get(info.id)
    if (row?.solved) continue
    const at = s.creationTimeSeconds
    if (!row) {
      const { id, topic, tags, rating } = pool.get(info.id) ?? info
      row = {
        id,
        topic,
        tags,
        rating,
        mode: kind === 'PRACTICE' ? 'practice' : 'contest',
        period: at > cutoff ? 'after' : 'before',
        solved: false,
        retries: 0,
        activityDays: [],
        implementationErrors: 0,
        retryMinutes: null,
        unresolved7d: false,
        firstAt: at,
        lastAt: at,
      }
      groups.set(id, row)
    } else {
      row.retries++
    }
    const day = Math.floor(at / 86400) * 86400
    if (row.activityDays.at(-1) !== day) row.activityDays.push(day)
    if (['COMPILATION_ERROR', 'RUNTIME_ERROR'].includes(s.verdict)) row.implementationErrors++
    row.lastAt = at
    row.solved = s.verdict === 'OK'
    if (row.solved && row.retries > 0) row.retryMinutes = (at - row.firstAt) / 60
    row.unresolved7d = !row.solved && now - at >= 7 * 86400
  }
  const history = [...groups.values()]
  const catalog = [...pool.values()].filter((p) => !seen.has(p.id))
  return { history, catalog, seen: [...seen] }
}
