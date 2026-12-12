import { journalFor, advance } from './journal.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, validateHandle, ApiError } from './codeforces.mjs'
import { normalize } from './normalize.mjs'

const defaultDir = fileURLToPath(new URL('./.cache/plans/', import.meta.url))
const maxSnapshotAge = 86400

// Store the latest completed report separately so a refresh never rewrites the baseline.
async function saveReport(path, report) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(tmp, JSON.stringify(report), { flag: 'wx', mode: 0o600 })
    await rename(tmp, path)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

async function readReport(path, key, plan, now, reason) {
  if (!plan) return null
  let report
  try {
    report = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
  const at = report?.meta?.asOf
  if (
    !Number.isSafeInteger(at) ||
    at > now ||
    now - at > maxSnapshotAge ||
    report.meta.cutoff !== plan.cutoff ||
    at < plan.cutoff ||
    report.meta.stale !== false ||
    report.source !== 'codeforces' ||
    report.scenario !== 'live' ||
    typeof report.handle !== 'string' ||
    report.handle.toLowerCase() !== key ||
    !Array.isArray(report.evidence) ||
    !Array.isArray(report.nodes) ||
    !Array.isArray(report.path)
  )
    return null
  const timestamp = new Date(at * 1000).toISOString()
  const label = reason === 'offline' ? 'Offline mode' : 'Codeforces unavailable'
  const message = label + '. Saved report from ' + timestamp + '. New attempts are not included.'
  return {
    ...report,
    evidence: [message, ...report.evidence],
    meta: { ...report.meta, stale: true, ageSeconds: now - at, cacheReason: reason },
  }
}

// Track the original learning objective separately from the engine's current recommendation.
function firstPlanComparison(plan, fresh, truncated) {
  const target = plan.target
  if (
    !target?.topic ||
    !Number.isFinite(target.rating) ||
    !['practice', 'contest'].includes(target.mode)
  )
    return null
  const matches = (row) =>
    row.topic === target.topic && row.rating === target.rating && row.mode === target.mode
  function summarize(rows) {
    const sample = rows.filter(matches)
    const solved = sample.filter((r) => r.solved).length
    const attempted = sample.length
    return {
      attempted,
      solved,
      successPct: attempted ? Math.round((100 * solved) / attempted) : null,
    }
  }
  const before = summarize(plan.baseline)
  const after = summarize(fresh)
  const assigned = summarize(fresh.filter((r) => plan.assigned.includes(r.id)))
  const ready = !truncated && before.attempted >= 3 && after.attempted >= 3
  const deltaPp = ready
    ? Math.round(100 * (after.solved / after.attempted - before.solved / before.attempted))
    : null
  return { ...target, before, after, assigned, deltaPp }
}

async function readPlan(path) {
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'))
    if (
      saved.version !== 1 ||
      !Number.isFinite(saved.cutoff) ||
      !Array.isArray(saved.baseline) ||
      !Array.isArray(saved.seen) ||
      !Array.isArray(saved.assigned)
    )
      throw new Error('Invalid plan')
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

export function createProfiles({
  client = createClient(),
  analyzeLive,
  planDir = defaultDir,
  now = () => Math.floor(Date.now() / 1000),
} = {}) {
  const pending = new Map()

  async function build(handle, key, offline, minutes) {
    const path = join(planDir, createHash('sha256').update(key).digest('hex') + '.json')
    const snapshot = path + '.report'
    const saved = await readPlan(path)
    if (offline) {
      const cached = await readReport(snapshot, key, saved, now(), 'offline')
      if (cached) return cached
      throw new ApiError(
        404,
        'No saved profile from the last 24 hours. Connect to Codeforces or try the demo.',
      )
    }
    let data
    try {
      data = await client.load(handle)
    } catch (error) {
      if (error instanceof ApiError && [429, 502, 503, 504].includes(error.status)) {
        const cached = await readReport(snapshot, key, saved, now(), error.status)
        if (cached) return cached
      }
      if (error instanceof ApiError && error.status === 404) await unlink(snapshot).catch(() => {})
      throw error
    }
    let ratings = { rating: data.rating, maxRating: data.maxRating }
    if (client.ratings) {
      try {
        ratings = await client.ratings(handle)
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        // Optional profile metadata must not discard a valid submission import.
      }
    }
    const at = now()
    const { history, catalog, seen } = normalize(data, at, saved?.cutoff ?? at)
    const meta = {
      truncated: Boolean(data.truncated),
      submissions: data.submissions.length,
      distinctProblems: history.length,
    }

    const oldIds = new Set(saved?.seen ?? [])
    // A previously seen ID cannot become fresh if the oldest submission drops out of pagination.
    for (const row of history) if (oldIds.has(row.id)) row.period = 'before'
    const eligible = catalog.filter((p) => !oldIds.has(p.id))
    const journal = path + '.journal'
    const state = await journalFor(journal, saved)
    // Remember later observations too, even when pagination drops an older page.
    const observed = new Set(state.seen ?? [])
    const safeCatalog = eligible.filter((p) => !observed.has(p.id))
    meta.eligibleProblems = safeCatalog.length
    state.seen = [...new Set([...observed, ...seen])]
    const context = {
      minutes,
      asOf: at,
      ...ratings,
      baseline: saved?.baseline,
      objective: saved?.target,
      goal: saved?.goal,
      previous: state.days,
      truncated: Boolean(meta.truncated || saved?.truncated),
    }
    const input = {
      handle,
      source: 'codeforces',
      scenario: 'live',
      history,
      catalog: safeCatalog,
      context,
    }
    // A new learner can still receive a placement path when the engine supports it.
    const report = analyzeLive(input)
    if (!history.length && !report?.path?.length) {
      throw new ApiError(
        422,
        'No graded attempts in completed contests or practice yet. Try a placement task first.',
      )
    }
    if (
      report?.source !== 'codeforces' ||
      report.scenario !== 'live' ||
      report.handle !== handle ||
      !Array.isArray(report.path) ||
      !Array.isArray(report.nodes) ||
      !Array.isArray(report.evidence) ||
      !report.comparison ||
      report.path.some((stage) => !Array.isArray(stage?.problems))
    ) {
      throw new ApiError(502, 'Live analysis returned an incompatible report.')
    }

    const available = new Map(safeCatalog.map((p) => [p.id, p]))
    const assigned = []
    for (const stage of report.path) {
      stage.problems = stage.problems.map((p) => {
        const canonical = available.get(p.id)
        if (!canonical)
          throw new ApiError(502, 'The engine selected an unavailable or duplicate problem.')
        assigned.push(p.id)
        available.delete(p.id)
        return canonical
      })
    }

    const { topic, rating, mode } = report.comparison
    const plan =
      saved ??
      (await saveFirst(planDir, path, {
        version: 1,
        cutoff: at,
        baseline: history,
        seen,
        assigned,
        truncated: meta.truncated,
        goal: report.target,
        target: { topic, rating, mode },
      }))
    // Keep current mastery up to date, but calculate impact against the frozen state at assignment.
    const fresh = history.filter((r) => r.period === 'after' && r.firstAt > plan.cutoff)
    if (saved || plan.cutoff !== at) {
      const frozen = analyzeLive({
        ...input,
        history: [...plan.baseline, ...fresh],
        context: { ...context, comparisonOnly: true },
      })
      report.comparison = frozen.comparison
      if (frozen.transfer) report.transfer = frozen.transfer
    }
    meta.cutoff = plan.cutoff
    meta.assignedIds = plan.assigned
    meta.followUp = fresh.length
    meta.assignedAttempted = fresh.filter((r) => plan.assigned.includes(r.id)).length
    meta.truncated ||= plan.truncated
    meta.firstPlanComparison = firstPlanComparison(plan, fresh, meta.truncated)
    if (meta.truncated) {
      report.evidence = [
        ...report.evidence,
        'History reached the import limit. Earlier attempts may be missing.',
      ]
      report.comparison = { ...report.comparison, deltaPp: null }
      if (report.transfer) report.transfer = { ...report.transfer, deltaPp: null }
    }
    meta.asOf = at
    meta.stale = false
    if (report.v3) {
      const offered = new Set(safeCatalog.map((p) => p.id))
      for (const day of report.v3.week)
        for (const p of day.problems) {
          if (!offered.delete(p.id)) throw new ApiError(502, 'Invalid weekly assignment.')
        }
      await saveReport(journal, advance(state, report, history, meta))
    }
    const result = { ...report, meta }
    try {
      await saveReport(snapshot, result)
    } catch {
      result.evidence = [...report.evidence, 'Could not save this update for offline use.']
      meta.snapshotWriteFailed = true
    }
    return result
  }

  return function profile(handle, { offline = false, minutes = 60 } = {}) {
    validateHandle(handle)
    if (!analyzeLive)
      throw new ApiError(
        501,
        'Live recommendations are pending engine integration. Try the labeled demo.',
      )
    const key = handle.toLowerCase()
    if (offline) return build(handle, key, true)
    const inflight = pending.get(key)
    if (inflight && inflight.minutes !== minutes) {
      return inflight.then(() => profile(handle, { minutes }))
    }
    if (!pending.has(key)) {
      if (pending.size >= 4) throw new ApiError(503, 'Import queue busy. Retry shortly.')
      const request = build(handle, key, false, minutes).finally(() => pending.delete(key))
      request.minutes = minutes
      pending.set(key, request)
    }
    return pending.get(key)
  }
}
