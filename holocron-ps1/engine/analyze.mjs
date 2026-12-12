import { groups } from './profile.mjs'
import { insights } from './insights.mjs'
import { codeforcesScale, selectedReports } from './platforms.mjs'
export { supportedPlatforms } from './platforms.mjs'
import { chainFor, independent, relationships, topics } from './concepts.mjs'
import { bands, compare, summarize } from './metrics.mjs'

export const supportsLiveProfiles = true

const rated = (r) => Number.isFinite(r.rating) && r.rating > 0
const active = (row) =>
  row.active === true || row.archived === false || (row.phase != null && row.phase !== 'FINISHED')

function targetFor(rows, catalog, scale) {
  const candidates = bands(rows.filter(rated))
  // Keep the original challenge visible even while its prerequisites get practice.
  const struggling = candidates.filter((b) => b.attempted - b.solved >= 2 && b.mastery < 50)
  const prerequisites = new Set(struggling.flatMap((b) => chainFor(b.topic).slice(0, -1)))
  const goals = struggling.filter((b) => !prerequisites.has(b.topic))
  goals.sort((a, b) => a.mastery - b.mastery || b.attempted - a.attempted || a.rating - b.rating)
  if (goals.length) return { ...goals[0], kind: 'gap' }
  // Prefer a repeatable first-submission pattern over simply picking the last task.
  // Restrict this to a single practice band. One long debugging session counts once.
  const recentBands = new Map()
  for (const row of rows.filter(rated).filter(r => r.mode === 'practice').slice(-100)) {
    const key = JSON.stringify([row.topic, row.rating])
    if (!recentBands.has(key)) recentBands.set(key, [])
    recentBands.get(key).push(row)
  }
  let best
  for (const group of recentBands.values()) {
    const recent = group.slice(-5)
    if (recent.length < 5 || recent.some(r => !Number.isInteger(r.retries) || r.retries < 0)) continue
    const retried = recent.filter(r => r.solved && r.retries > 0).length
    const solved = recent.filter(r => r.solved).length
    if (retried < 3 || solved < 4) continue
    const last = recent.at(-1)
    const position = rows.lastIndexOf(last)
    if (!best || retried > best.retried || (retried === best.retried && position > best.position)) {
      best = { topic:last.topic, rating:last.rating, mode:last.mode, kind:'retry', retried, solved, position }
    }
  }
  if (best) return best
  const last = rows.filter(rated).at(-1)
  if (last) return { topic: last.topic, rating: last.rating, mode: last.mode, kind: 'check' }
  const available = catalog.filter(rated).sort((a, b) => a.rating - b.rating)
  const known = rows.at(-1)?.topic
  const first =
    available.find((p) => p.topic === (known || 'implementation') && p.rating <= scale.preferred) ??
    available.find((p) => p.rating <= scale.ceiling)
  return {
    topic: first?.topic || known || 'implementation',
    rating: first?.rating ?? scale.start,
    mode: 'practice',
    kind: 'placement',
  }
}

function checkpoint(rows) {
  if (rows.length < 3) return 'pending'
  const wins = rows.slice(-3).filter((r) => r.solved).length
  return wins >= 2 ? 'advance' : wins === 0 ? 'lower' : 'repeat'
}

function foundation(goal, baseline, follow, scale) {
  const chain = chainFor(goal.topic)
  const checks = []
  // Diagnose the nearest prerequisite first. Only descend if it is struggling.
  if (goal.kind === 'gap') {
    for (let i = chain.length - 2; i >= 0; i--) {
      const topic = chain[i]
      const separate = (r) =>
        r.topic === topic && rated(r) && chain.slice(i + 1).every((child) => independent(r, child))
      const candidates = bands(baseline.filter((r) => separate(r) && r.rating <= goal.rating))
      candidates.sort(
        (a, b) =>
          Number(b.attempted >= 3) - Number(a.attempted >= 3) ||
          Number(b.mode === 'practice') - Number(a.mode === 'practice') ||
          b.rating - a.rating,
      )
      const band = candidates[0]
      const rating = band?.rating ?? scale.shift(goal.rating, -2)
      const mode = band?.mode ?? 'practice'
      const fresh = follow.filter(
        (r) => separate(r) && r.mode === 'practice' && r.rating === rating,
      )
      let result = checkpoint(fresh)
      // After a step down, count only easier work since the most recent failed checkpoint.
      const easier = scale.shift(rating, -2)
      if (result === 'lower' && easier < rating) {
        const recovery = follow
          .slice(follow.lastIndexOf(fresh.at(-1)) + 1)
          .filter((r) => separate(r) && r.mode === 'practice' && r.rating === easier)
        if (checkpoint(recovery) === 'advance') result = 'recovered'
      }
      const easierSuccess = candidates.find((b) =>
        b.mode === mode && b.rating < rating && b.attempted >= 3 && b.mastery >= 60)
      const prior =
        !band || band.attempted < 3
          ? 'unknown'
          : band.mastery >= 60
            ? 'strong'
            : band.mastery < 50
              ? easierSuccess ? 'level' : mode === 'contest' ? 'contestOnly' : 'weak'
              : 'mixed'
      const ready = result === 'advance' || (result === 'pending' && prior === 'strong')
      checks.push({
        topic,
        rating,
        mode,
        prior,
        easierSuccess: prior === 'level' ? {
          rating: easierSuccess.rating, solved: easierSuccess.solved, attempted: easierSuccess.attempted,
        } : null,
        result,
        ready,
        fresh: fresh.length,
        solved: band?.solved ?? 0,
        attempted: band?.attempted ?? 0,
        lastThreeSolved: fresh.slice(-3).filter((r) => r.solved).length,
      })
      if (ready || prior !== 'weak' || result !== 'pending') break
    }
  }
  return checks
}

function stages(goal, focus, follow, checks, scale) {
  const { topic, rating: level } = goal
  const intro = scale.shift(level, -1)
  const bridge = checks[checks.indexOf(focus) - 1]
  const apply = bridge
    ? [bridge.topic, bridge.rating, 'Recheck this skill after its own prerequisite.']
    : [topic, intro, 'Try a target problem at the introductory level.']
  const verify = [topic, level, 'Check transfer on a fresh problem at the original difficulty.']
  const stretch = [
    topic,
    scale.shift(level, 1),
    'Increase difficulty only after independent solves.',
  ]
  if (focus && !focus.ready) {
    const { topic: base, rating, prior, result } = focus
    const retry = [base, rating, 'Repeat the checkpoint on three unseen problems.']
    if (result === 'recovered') return [retry, apply, verify]
    if (result === 'lower')
      return [
        [
          base,
          scale.shift(rating, -2),
          'No solves in the latest three. Rebuild the skill at a lower level.',
        ],
        retry,
        apply,
      ]
    if (['level','contestOnly','unknown'].includes(prior) && result === 'pending')
      return [
        [base, rating, prior === 'level'
          ? 'Test the harder level in isolation before reviewing the basics.'
          : prior === 'contestOnly'
            ? 'Try one untimed practice task at the same rating to check whether the contest pattern persists.'
            : 'Test the prerequisite separately before drawing conclusions.', 1],
        retry,
        apply,
      ]
    return [
      [
        base,
        rating,
        result === 'repeat'
          ? 'One of three solved. Consolidate at the current level.'
          : 'Check the suspected gap with three independent practice problems.',
      ],
      apply,
      verify,
    ]
  }
  if (goal.kind === 'placement') {
    const first = [
      topic,
      level,
      'Begin with a placement task. There is no rated topic baseline.',
      1,
    ]
    return [first, [topic, level, 'Confirm the starting level on fresh tasks.'], stretch]
  }
  const trial = follow.filter((r) => r.topic === topic && r.mode === 'practice' && rated(r))
  const recentLevel = trial.at(-1)?.rating
  const sameLevel = trial.filter((r) => r.rating === recentLevel)
  const outcome = checkpoint(sameLevel)
  if (goal.kind === 'retry' && (!recentLevel || recentLevel === level) && outcome !== 'lower') {
    const clean = sameLevel.slice(-3).filter(r => r.solved && r.retries === 0).length
    if (sameLevel.length < 3 || clean < 2) {
      return [
        [topic, level, 'Before submitting, check boundary cases and trace one example. Aim for two first-try solves in three tasks.'],
        [topic, level, 'Repeat on fresh tasks to check consistency.'],
        stretch,
      ]
    }
  }
  if (recentLevel && outcome === 'pending')
    return [
      [
        topic,
        recentLevel,
        'Complete three practice attempts at this level before changing difficulty.',
      ],
      verify,
      stretch,
    ]
  if (outcome === 'lower')
    return [
      [
        topic,
        scale.shift(recentLevel, -2),
        'Rebuild confidence after three unsuccessful attempts.',
      ],
      [topic, recentLevel, 'Retry the checkpoint on new problems.'],
      verify,
    ]
  if (outcome === 'repeat')
    return [[topic, recentLevel, 'One of three solved. Stay at this difficulty.'], verify, stretch]
  if (outcome === 'advance')
    return [
      [
        topic,
        scale.shift(recentLevel, 1),
        'At least two recent solves support a harder checkpoint.',
      ],
      [topic, scale.shift(recentLevel, 1), 'Confirm the new level independently.'],
      [topic, scale.shift(recentLevel, 2), 'Stretch only after the checkpoint passes.'],
    ]
  if (goal.kind === 'check')
    return [[topic, level, 'Collect more evidence at a familiar difficulty.'], verify, stretch]
  return [apply, verify, stretch]
}

function assign(route, catalog, history, goal) {
  const used = new Set(history.map((r) => r.id))
  const lineage = chainFor(goal.topic)
  return route.map(([topic, rating, reason, count = 3]) => {
    const problems = []
    const avoid = lineage.slice(lineage.indexOf(topic) + 1)
    for (const p of catalog) {
      if (
        p.topic !== topic ||
        p.rating !== rating ||
        used.has(p.id) ||
        avoid.some((child) => !independent(p, child))
      )
        continue
      used.add(p.id)
      problems.push({ ...p, ...(p.tags ? { tags: [...p.tags] } : {}) })
      if (problems.length === count) break
    }
    return { topic, rating, reason, problems }
  })
}

export function analyze(input) {
  return analyzeOne(input, codeforcesScale, input.context ?? {})
}

export function analyzePlatforms(input) {
  return selectedReports(input, analyzeOne)
}

function analyzeOne({ handle, source, scenario, history = [], catalog = [] }, scale, context) {
  const seen = new Set()
  const blocked = new Set([...history, ...catalog].filter(active).map((r) => r.id))
  const rows = history.filter((r) => {
    if (!r.id || seen.has(r.id) || !r.topic || blocked.has(r.id) || typeof r.solved !== 'boolean')
      return false
    seen.add(r.id)
    return true
  })
  const eligible = catalog
    .filter((p) => p.id && p.topic && rated(p) && !blocked.has(p.id))
    .sort((a, b) => (a.tags?.length ?? 1) - (b.tags?.length ?? 1))
  const baseline = rows.filter((r) => r.period !== 'after')
  const follow = rows.filter(
    (r) => r.period === 'after' && !r.crossPeriod && r.comparable !== false,
  )
  // The API retains untagged attempts for statistics but never recommends that category.
  const classified = rows.filter((r) => r.topic !== 'unclassified')
  const prior = baseline.filter((r) => r.topic !== 'unclassified')
  const goal = targetFor(prior.some(rated) ? prior : classified, eligible, scale)
  const checks = foundation(goal, baseline, follow, scale)
  const focus = checks.findLast((c) => !c.ready) ?? checks[0]
  const path = assign(stages(goal, focus, follow, checks, scale), eligible, history, goal)
  const chain = chainFor(goal.topic)
  const comparable = rows.filter(
    (r) => !chain.slice(chain.indexOf(r.topic) + 1).some((child) => !independent(r, child)),
  )
  const baselineCheck = foundation(goal, baseline, [], scale).findLast((c) => !c.ready)
  const anchor = baselineCheck ?? goal
  const comparison = compare(comparable, anchor.topic, anchor.rating, anchor.mode)
  const transfer = compare(rows, goal.topic, goal.rating, goal.mode)
  const included = new Set([...topics, ...rows.map((r) => r.topic), goal.topic])
  const byTopic = groups(rows, (r) => r.topic)
  const nodes = [...included].map((topic) => {
    const group = byTopic.get(topic) ?? []
    return { topic, ...summarize(group), bands: bands(group) }
  })
  const diagnosis = describe(goal, focus, path[0], scale)
  const evidence = [
    ...(goal.kind === 'retry' ? [
      `Of the last five matching practice tasks, ${goal.solved} were solved and ${goal.retried} required resubmission before acceptance.`,
    ] : []),
    ...checks.flatMap((c) => {
      const lower = c.easierSuccess
      return [
        ...(lower ? [`${c.topic} at ${scale.display(lower.rating)} (${c.mode}): ${lower.solved}/${lower.attempted} solved at the easier level.`] : []),
        c.attempted ? `${c.topic} at ${scale.display(c.rating)} (${c.mode}): ${c.solved}/${c.attempted} separate baseline solves.`
          : `No independent ${c.topic} attempts at or below ${scale.display(goal.rating)}.`,
      ]
    }),
    `${goal.topic} at ${scale.display(goal.rating)} (${goal.mode}): ${transfer.before.solved}/${transfer.before.attempted} baseline solves.`,
    ...checks
      .filter((c) => c.fresh)
      .map(
        (c) =>
          `${c.topic} at ${scale.display(c.rating)}: ${c.lastThreeSolved}/${Math.min(3, c.fresh)} recent practice solves. Checkpoint: ${c.result}.`,
      ),
  ]
  if (comparison.status !== 'descriptive')
    evidence.push('Small sample. Treat this pattern as tentative.')
  if (path.some((step) => !step.problems.length))
    evidence.push('Some stages have no fresh problems at the requested level.')
  const report = {
    handle,
    source,
    scenario,
    nodes,
    edges: relationships.map((r) => [r.from, r.to]),
    edgeReasons: relationships.map((r) => ({ ...r })),
    diagnosis,
    evidence,
    path,
    comparison,
    transfer,
    target: { topic: goal.topic, rating: goal.rating, mode: goal.mode },
    objective: goal.kind,
    checks,
  }
  if (context && !context.comparisonOnly) report.v3 = insights(report, rows, eligible, context)
  return report
}

function describe(goal, focus, next, scale) {
  const target = goal.topic
  if (goal.kind === 'retry') {
    if (next.rating > goal.rating) return `You passed the first-try checkpoint in ${target}. Try a harder problem.`
    if (next.rating < goal.rating) return `Rebuild consistency in ${target} on easier practice first.`
    return `You usually solve these ${target} problems. Practice getting them accepted on the first submission.`
  }
  if (goal.kind === 'placement')
    return `No rated topic history yet. Start with a placement task in ${target}.`
  if (goal.kind === 'check')
    return `No repeated difficulty identified. Check consistency in ${target}.`
  if (!focus) return `The baseline showed difficulty with ${target}. Check this skill directly.`
  const base = focus.topic
  if (focus.ready) return `Recent ${base} results support trying ${target} directly.`
  if (focus.result === 'recovered')
    return `Easier practice went well. Recheck ${base} at ${scale.display(next.rating)}.`
  if (focus.result === 'lower') return `Try easier ${base} practice before returning to ${target}.`
  if (focus.result === 'repeat') return `Mixed results. Repeat ${base} at ${scale.display(next.rating)}.`
  if (focus.prior === 'level')
    return `You solved ${base} problems at ${scale.display(focus.easierSuccess.rating)}. Check whether the jump to ${scale.display(focus.rating)} explains the difficulty.`
  if (focus.prior === 'contestOnly')
    return `The evidence for ${base} comes from contests. Check it in practice before assuming a gap.`
  if (focus.prior === 'mixed')
    return `Mixed evidence for ${base}. Test it separately before moving on.`
  if (focus.prior === 'unknown')
    return `Too little separate evidence for ${base}. Try a diagnostic first.`
  return `A gap in ${base} may be affecting ${target}. Test it on separate problems.`
}
