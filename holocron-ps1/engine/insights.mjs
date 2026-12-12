import { buildProfile, evaluate } from './profile.mjs'
import { diagnose } from './diagnose.mjs'
import { weekFor } from './week.mjs'

export function insights(report, rows, catalog, context = {}) {
  const profile = buildProfile(rows, context)
  const findings = diagnose(rows, report)
  const week = weekFor(report, rows, catalog, context.minutes ?? 60, context.previous)
  const firstOpen = week.find((day) => day.problems.length)
  const lead = findings[0]
  if (firstOpen && !['insufficient', 'target'].includes(lead.cause)) {
    firstOpen.revision = lead.intervention + ' ' + firstOpen.revision
    firstOpen.reason += ' ' + lead.observed
  }
  if (week[6].problems.length) week[6].revision += ' ' + lead.reassess
  const baseline = context.baseline ?? rows.filter((r) => r.period === 'before')
  const fresh = rows.filter((r) => r.period === 'after' && !r.crossPeriod && r.comparable !== false)
  const progress = evaluate(
    baseline,
    fresh,
    context.objective ?? report.comparison,
    context.goal ?? report.target,
    Boolean(context.truncated),
  )
  return { profile, findings, week, progress, snapshots: context.snapshots ?? [] }
}
