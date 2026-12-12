import { groups, rates, rated } from './profile.mjs'

export function diagnose(rows, report) {
  const out = []
  function add(cause, observed, hypothesis, evidence, alternatives, intervention, reassess, n) {
    out.push({
      cause,
      observed,
      hypothesis,
      evidence,
      confidence: n >= 5 ? 'moderate' : 'low',
      alternatives,
      intervention,
      reassess,
    })
  }
  const focus = report.checks.findLast((c) => !c.ready)
  const goal = report.target.topic
  const topicRows = rows.filter((r) => r.topic === goal && rated(r))
  const goalRows = topicRows.filter(
    (r) => r.rating === report.target.rating && r.mode === report.target.mode,
  )
  const record = (r) => r.solved + '/' + r.attempted + ' solved'
  if (focus && (focus.prior === 'weak' || focus.result === 'lower')) {
    add(
      'foundation',
      'Repeated difficulty with ' + goal,
      'A gap in ' + focus.topic + ' may be limiting progress.',
      [
        ...report.evidence.slice(0, report.checks.length + 1),
        focus.lastThreeSolved +
          ' of ' +
          Math.min(3, focus.fresh) +
          ' latest prerequisite drills solved.',
      ],
      ['The tasks may require other skills.', 'The rating may be too high.'],
      'Practise ' + focus.topic + ' separately.',
      'Solve at least two of three new prerequisite drills, then retry ' + goal + '.',
      Math.min(focus.attempted, goalRows.length),
    )
  }
  // Match by concept and rating before comparing environments.
  for (const items of groups(topicRows, (r) => r.rating).values()) {
    const p = rates(items.filter((r) => r.mode === 'practice')),
      c = rates(items.filter((r) => r.mode === 'contest'))
    if (Math.min(p.attempted, c.attempted) >= 3 && p.successPct - c.successPct >= 30) {
      add(
        'contest',
        goal + ' at ' + items[0].rating + ' is weaker in contests.',
        'Contest conditions may reduce performance.',
        ['Practice ' + record(p), 'Contest ' + record(c)],
        ['Practice may include hints.', 'Problem mixes may differ.'],
        'Try a timed set of archived tasks.',
        'Compare three more tasks per mode at the same level.',
        Math.min(p.attempted, c.attempted),
      )
      break
    }
  }
  const sorted = Array.from(
    groups(
      topicRows.filter((r) => r.mode === report.target.mode),
      (r) => r.rating,
    ),
    ([rating, list]) => ({ rating, ...rates(list) }),
  )
    .filter((b) => b.attempted >= 3)
    .sort((a, b) => a.rating - b.rating)
  const hard = sorted.find((b) => b.rating === report.target.rating && b.successPct <= 40)
  const easy = sorted.findLast((b) => b.rating < hard?.rating && b.successPct >= 70)
  if (hard && easy)
    add(
      'difficulty',
      'Success drops on harder ' + goal + ' tasks.',
      'The current difficulty may exceed the demonstrated range.',
      [easy.rating + ' ' + record(easy), hard.rating + ' ' + record(hard)],
      ['A new subtopic may account for the drop.'],
      'Bridge from ' + easy.rating + ' toward ' + hard.rating + '.',
      'Check three fresh intermediate tasks before increasing difficulty.',
      Math.min(easy.attempted, hard.attempted),
    )
  for (const list of groups(topicRows, (r) => JSON.stringify([r.rating, r.mode])).values()) {
    if (list.length < 6) continue
    const earlier = rates(list.slice(-6, -3)),
      recent = rates(list.slice(-3))
    if (earlier.solved >= 2 && recent.solved === 0) {
      add(
        'regression',
        'Recent performance fell on ' + goal + ' at ' + list[0].rating + '.',
        'Previously demonstrated knowledge may need revision.',
        ['Previous three: ' + record(earlier), 'Latest three: ' + record(recent)],
        ['A small run of harder variants can mimic regression.'],
        'Reconstruct the approach on an easier archived problem.',
        'Recheck with three new problems at the same rating and mode.',
        3,
      )
      break
    }
  }
  const implementation = topicRows.filter((r) => r.implementationErrors > 0)
  if (implementation.length >= 3)
    add(
      'implementation',
      'Repeated compilation or runtime failures on ' + goal + '.',
      'Implementation reliability may be limiting performance.',
      [
        implementation.length +
          ' of ' +
          topicRows.length +
          ' tasks had a compilation or runtime error.',
      ],
      ['Algorithmic errors and environment differences can produce the same verdicts.'],
      'Check bounds, input handling and edge cases before submitting.',
      'Track the next five tasks for repeat errors.',
      implementation.length,
    )
  const group = rates(topicRows)
  if (
    group.attempted >= 5 &&
    group.successPct >= 75 &&
    group.firstTryPct != null &&
    group.firstTryPct < 50
  )
    add(
      'reliability',
      'Frequent eventual solves but few first-try solves in ' + goal + '.',
      'Understanding may be stronger than first-attempt reliability.',
      [record(group), group.firstTryPct + '% first-try accuracy.'],
      ['Some solves may have used editorials.'],
      'Dry-run small counterexamples before the first submission.',
      'Measure first-try accuracy across the next five fresh tasks.',
      group.attempted,
    )
  if (!out.length) {
    const limited =
      goalRows.length < 3 || (focus?.prior === 'unknown' && focus.result === 'pending')
    add(
      limited ? 'insufficient' : 'target',
      report.diagnosis,
      limited
        ? 'The available attempts cannot isolate a cause.'
        : 'The target skill warrants a direct check.',
      [record(rates(goalRows)) + ' in the selected target band.', ...report.evidence.slice(0, 2)],
      ['Problem selection, time pressure and assistance are unobserved.'],
      report.path[0].reason,
      'Reassess after three fresh practice results at one level.',
      limited ? 0 : goalRows.length,
    )
  }
  return out
}
