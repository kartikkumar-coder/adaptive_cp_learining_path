import { readFile } from 'node:fs/promises'
import { ApiError } from './codeforces.mjs'

// A separate atomic journal keeps completion evidence when a task is retried later.
export async function journalFor(file, plan) {
  if (!plan) return { snapshots: [], tasks: [], days: [] }
  try {
    const state = JSON.parse(await readFile(file, 'utf8'))
    if (
      state.cutoff !== plan.cutoff ||
      !['snapshots', 'tasks', 'days'].every((k) => Array.isArray(state[k]))
    )
      throw Error()
    return state
  } catch (e) {
    if (e.code === 'ENOENT') return { snapshots: [], tasks: [], days: [] }
    throw new ApiError(500, 'Cannot read the training journal. Preserve it for recovery.')
  }
}

export function advance(state, report, history, meta) {
  const { profile, week } = report.v3
  const { attempted, solved, firstTryPct, rating } = profile
  const current = {
    asOf: meta.asOf,
    attempted,
    solved,
    firstTryPct,
    rating,
    truncated: meta.truncated,
  }
  const last = state.snapshots.at(-1)
  if (!last || Object.keys(current).some((k) => k !== 'asOf' && last[k] !== current[k]))
    state.snapshots.push(current)
  report.v3.snapshots = state.snapshots
  const tasks = new Map(state.tasks.map((t) => [t.id, t]))
  for (const day of week)
    for (const p of day.problems) {
      const old = tasks.get(p.id)
      tasks.set(p.id, { id: p.id, at: old?.at ?? meta.asOf, day: day.day })
    }
  state.days = week.map(({ problems, ...day }) => {
    const assigned = problems.map((p) => tasks.get(p.id))
    return {
      day,
      completedIds: day.completedIds,
      assigned,
      quota: assigned.length + day.completedIds.length,
    }
  })
  // Keep assigned tasks which are attempted but still unresolved.
  const rows = new Map(history.map((r) => [r.id, r]))
  for (const t of tasks.values()) {
    const row = rows.get(t.id)
    if (row && !row.solved && row.firstAt > t.at) state.days[t.day - 1].assigned.push(t)
  }
  state.tasks = Array.from(tasks.values())
  state.cutoff = meta.cutoff
  return state
}
