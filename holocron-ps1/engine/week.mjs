import { chainFor } from './concepts.mjs'

// A day is a practice slot. A budget is a scheduling choice, not an inferred solve time.
export function weekFor(report, rows, catalog, minutes, previous = []) {
  const used = new Set([...rows.map((r) => r.id), ...previous.flatMap((d) => d.completedIds)])
  const byId = new Map(rows.map((r) => [r.id, r]))
  const levels = new Map()
  const chain = chainFor(report.target.topic)
  for (const p of catalog) {
    if (used.has(p.id) || p.topic === 'unclassified') continue
    const pos = chain.indexOf(p.topic)
    if (pos >= 0 && chain.slice(pos + 1).some((t) => p.tags?.includes(t))) continue
    if (!levels.has(p.topic)) levels.set(p.topic, [])
    levels.get(p.topic).push(p)
  }
  const count = Math.min(4, Math.max(1, Math.floor(minutes / 30)))
  const tasks = [0, 0, 0, 1, 1, 2, 2]

  const prompts = [
    'Recall the core idea and solve a diagnostic',
    'Implement the idea from memory',
    'Check accuracy on unseen exercises',
    'Connect the prerequisite to the next technique',
    'Test boundary cases before submitting',
    'Attempt the target without hints',
    'Review transfer and choose the next checkpoint',
  ]
  const revisions = [
    'Write the invariant and trace a tiny example.',
    'Review the first failing case or construct a counterexample.',
    'Compare first-try solves and retries with the baseline.',
    'Explain how the prerequisite changes the approach.',
    'Revisit one previous mistake without an editorial.',
    'Record which step required help and repeat it unaided.',
    'Compare the latest checkpoint with the original objective.',
  ]
  const week = tasks.map((idx, i) => {
    const old = previous[i]
    const completed = new Set(old?.completedIds ?? [])
    for (const task of old?.assigned ?? []) {
      const row = byId.get(task.id)
      if (row?.solved && row.firstAt > task.at) completed.add(task.id)
    }
    const done = completed.size > 0 && completed.size >= (old?.quota ?? count)
    if (done) {
      return { ...old.day, completedIds: [...completed], problems: [], budgetMinutes: minutes }
    }
    const stage = report.path[idx]
    const { topic, reason } = stage
    const parent = report.edges.find(([, to]) => to === topic)?.[0] ?? null
    const pool = (levels.get(topic) ?? []).filter((p) => !used.has(p.id))
    const candidates = pool.filter(
      (p) => p.rating >= stage.rating - 200 && p.rating <= stage.rating,
    )
    // Only allow a small upward fallback for a familiar target, never for remediation.
    if (
      !candidates.length &&
      idx > 0 &&
      report.target.topic === topic &&
      rows.some((r) => r.solved && r.topic === topic && r.rating >= stage.rating)
    ) {
      candidates.push(...pool.filter((p) => p.rating === stage.rating + 100))
    }
    const rating = candidates.reduce((best, p) => Math.max(best, p.rating), 0) || stage.rating
    const problems = []
    const quota = Math.max(completed.size ? old.quota : 0, count)
    for (const p of candidates) {
      if (problems.length >= Math.min(count, quota - completed.size)) break
      if (p.rating !== rating || used.has(p.id)) continue
      problems.push({ ...p })
      used.add(p.id)
    }
    const measured = rows
      .filter(
        (r) =>
          r.topic === topic &&
          r.rating === rating &&
          r.solved &&
          Number.isFinite(r.studyMinutes) &&
          r.studyMinutes > 0,
      )
      .map((r) => r.studyMinutes)
      .sort((a, b) => a - b)
    const n = measured.length
    const estimatedMinutes =
      problems.length && n >= 3
        ? Math.round(
            (problems.length * (measured[Math.floor(n / 2)] + measured[Math.floor((n - 1) / 2)])) /
              2,
          )
        : null
    const day = {
      day: i + 1,
      objective: prompts[i] + ' (' + topic + ')',
      topics: [topic],
      prerequisite: parent,
      rating,
      completedIds: [...completed],
      budgetMinutes: minutes,
      estimatedMinutes,
      reason:
        reason +
        (rating < stage.rating
          ? ' Using the nearest available lower band.'
          : rating > stage.rating
            ? ' No match at this level. Try one step up based on prior solves.'
            : '') +
        (!problems.length
          ? ' No matching fresh task is available. Use the revision activity.'
          : ''),
      successCriteria: problems.length
        ? 'Solve the listed tasks and record retries.'
        : 'Explain the approach and trace two edge cases.',
      revision: revisions[i],
    }
    return { ...day, problems }
  })
  return week
}
