import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, validateHandle, ApiError } from './codeforces.mjs'
import { normalize } from './normalize.mjs'

const defaultDir = fileURLToPath(new URL('./.cache/plans/', import.meta.url))

// Track the original learning objective separately from the engine's current recommendation.
function firstPlanComparison(plan, fresh, truncated) {
  const target = plan.target
  if (!target?.topic || !Number.isFinite(target.rating) || !['practice','contest'].includes(target.mode)) return null
  const matches = row => row.topic === target.topic && row.rating === target.rating && row.mode === target.mode
  function summarize(rows) {
    const sample = rows.filter(matches)
    const solved = sample.filter(r => r.solved).length
    const attempted = sample.length
    return { attempted, solved, successPct: attempted ? Math.round(100 * solved / attempted) : null }
  }
  const before = summarize(plan.baseline)
  const after = summarize(fresh)
  const assigned = summarize(fresh.filter(r => plan.assigned.includes(r.id)))
  const ready = !truncated && before.attempted >= 3 && after.attempted >= 3
  const deltaPp = ready ? Math.round(100 * (after.solved / after.attempted - before.solved / before.attempted)) : null
  return { ...target, before, after, assigned, deltaPp }
}

async function readPlan(path) {
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'))
    if (saved.version !== 1 || !Number.isFinite(saved.cutoff) || !Array.isArray(saved.baseline)
      || !Array.isArray(saved.seen) || !Array.isArray(saved.assigned)) throw new Error('Invalid plan')
    return saved
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw new ApiError(500, 'Cannot read the saved plan. Check the local plan directory.')
  }
}

// The local server coalesces requests per handle. Publish a complete file in one rename.
async function saveFirst(dir, path, plan) {
  const tmp = join(dir, randomUUID() + '.tmp')
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await writeFile(tmp, JSON.stringify(plan), { flag: 'wx', mode: 0o600 })
    const existing = await readPlan(path)
    if (existing) return existing
    await rename(tmp, path)
    return plan
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(500, 'Cannot save the baseline. Check local plan directory permissions.')
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

export function createProfiles({ client = createClient(), analyzeLive, planDir = defaultDir,
  now = () => Math.floor(Date.now() / 1000) } = {}) {
  const pending = new Map()

  async function build(handle, key) {
    const path = join(planDir, createHash('sha256').update(key).digest('hex') + '.json')
    const saved = await readPlan(path)
    const data = await client.load(handle)
    const at = now()
    const { history, catalog, seen } = normalize(data, at, saved?.cutoff ?? at)
    const meta = { truncated: Boolean(data.truncated), submissions: data.submissions.length,
      distinctProblems: history.length }

    const oldIds = new Set(saved?.seen ?? [])
    // A previously seen ID cannot become fresh if the oldest submission drops out of pagination.
    for (const row of history) if (oldIds.has(row.id)) row.period = 'before'
    const eligible = catalog.filter(p => !oldIds.has(p.id))
    meta.eligibleProblems = eligible.length
    const input = { handle, source: 'codeforces', scenario: 'live', history, catalog: eligible }
    // A new learner can still receive a placement path when the engine supports it.
    const report = analyzeLive(input)
    if (!history.length && !report?.path?.length) {
      throw new ApiError(422, 'No graded attempts in completed contests or practice yet. Try a placement task first.')
    }
    if (report?.source !== 'codeforces' || report.scenario !== 'live' || report.handle !== handle ||
        !Array.isArray(report.path) || !Array.isArray(report.nodes) || !report.comparison) {
      throw new ApiError(502, 'Live analysis returned an incompatible report.')
    }

    const available = new Map(eligible.map(p => [p.id, p]))
    const assigned = []
    for (const stage of report.path) {
      stage.problems = stage.problems.map(p => {
        const canonical = available.get(p.id)
        if (!canonical) throw new ApiError(502, 'The engine selected an unavailable or duplicate problem.')
        assigned.push(p.id)
        available.delete(p.id)
        return canonical
      })
    }

    const { topic, rating, mode } = report.comparison
    const plan = saved ?? await saveFirst(planDir, path, {
      version: 1, cutoff: at, baseline: history, seen, assigned, truncated: meta.truncated,
      target: { topic, rating, mode }
    })
    // Keep current mastery up to date, but calculate impact against the frozen state at assignment.
    const fresh = history.filter(r => r.period === 'after' && r.firstAt > plan.cutoff)
    if (saved || plan.cutoff !== at) {
      const frozen = analyzeLive({ ...input, history: [...plan.baseline, ...fresh] })
      report.comparison = frozen.comparison
    }
    meta.cutoff = plan.cutoff
    meta.assignedIds = plan.assigned
    meta.followUp = fresh.length
    meta.assignedAttempted = fresh.filter(r => plan.assigned.includes(r.id)).length
    meta.truncated ||= plan.truncated
    meta.firstPlanComparison = firstPlanComparison(plan, fresh, meta.truncated)
    if (meta.truncated) {
      report.evidence = [...report.evidence, 'History reached the import limit. Earlier attempts may be missing.']
      report.comparison = { ...report.comparison, deltaPp: null }
    }
    return { ...report, meta }
  }

  return function profile(handle) {
    validateHandle(handle)
    if (!analyzeLive) throw new ApiError(501, 'Live recommendations are pending engine integration. Try the labeled demo.')
    const key = handle.toLowerCase()
    if (!pending.has(key)) {
      if (pending.size >= 4) throw new ApiError(503, 'Import queue busy. Retry shortly.')
      pending.set(key, build(handle, key).finally(() => pending.delete(key)))
    }
    return pending.get(key)
  }
}
