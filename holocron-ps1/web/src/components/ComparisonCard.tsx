import { ArrowRight, TrendingUp, TrendingDown, Minus } from 'lucide-react'
import type { ComparisonReport } from '../types/report'
import { useCountUp } from '../hooks/useCountUp'

interface ComparisonCardProps {
  comparison: ComparisonReport | null
  isDemo: boolean
}

function formatPct(pct: number | null): string {
  return pct !== null ? `${pct}% solved` : 'No attempts yet'
}

function formatDelta(deltaPp: number | null): {
  text: string
  toneClass: string
  Icon: typeof TrendingUp
} {
  if (deltaPp === null) {
    return { text: 'Pending follow-up', toneClass: 'badge-neutral', Icon: Minus }
  }
  if (deltaPp > 0) {
    return { text: `+${deltaPp} pp`, toneClass: 'badge-good', Icon: TrendingUp }
  }
  if (deltaPp < 0) {
    return { text: `${deltaPp} pp`, toneClass: 'badge-low', Icon: TrendingDown }
  }
  return { text: '0 pp', toneClass: 'badge-neutral', Icon: Minus }
}

export function ComparisonCard({ comparison, isDemo }: ComparisonCardProps) {
  const animatedBeforePct = useCountUp(comparison?.before.successPct ?? null)
  const animatedAfterPct = useCountUp(comparison?.after.successPct ?? null)
  const animatedDelta = useCountUp(comparison?.deltaPp ?? null)

  if (!comparison) {
    return (
      <section className="card" aria-labelledby="comparison-heading">
        <div className="card-header">
          <h2 id="comparison-heading">Matched Checkpoint Comparison</h2>
        </div>
        <p className="empty-copy">
          Comparison data is unavailable for this report.
        </p>
      </section>
    )
  }

  const delta = formatDelta(animatedDelta)
  const pendingReason = comparison.before.attempted === 0
    ? 'No matching baseline attempts are available for this comparison.'
    : comparison.after.attempted === 0
      ? 'Try a new problem at the same topic, rating and mode to start comparing progress.'
      : 'There is not enough comparable history to report a change yet.'
  const DeltaIcon = delta.Icon

  return (
    <section className="card" aria-labelledby="comparison-heading">
      <div className="card-header">
        <div>
          <h2 id="comparison-heading">Matched Checkpoint Comparison</h2>
          <p className="card-subtitle">
            {comparison.topic} · {comparison.rating !== null ? `Rating ${comparison.rating}` : 'Any rating'} ·{' '}
            {comparison.mode}
          </p>
        </div>
        <span className={`badge ${delta.toneClass}`}>
          <DeltaIcon size={13} aria-hidden="true" />
          {delta.text}
        </span>
      </div>

      <div className="comparison-row">
        <div className="comparison-box">
          <span className="comparison-label">Before plan</span>
          <strong className="comparison-value">
            {comparison.before.attempted ? `${comparison.before.solved}/${comparison.before.attempted}` : '—'}
          </strong>
          <span className="comparison-sub">
            {formatPct(animatedBeforePct)}
          </span>
          {comparison.before.attempted > 0 && comparison.before.firstTrySolves != null && (
            <span className="comparison-sub">{comparison.before.firstTrySolves}/{comparison.before.attempted} on first try</span>
          )}
          <div className="progress-track progress-track-sm" aria-hidden="true">
            <div
              className="progress-fill bar-neutral"
              style={{ width: `${comparison.before.successPct ?? 0}%` }}
            />
          </div>
        </div>

        <ArrowRight className="comparison-arrow" size={18} aria-hidden="true" />

        <div className="comparison-box">
          <span className="comparison-label">After plan</span>
          <strong className="comparison-value">
            {comparison.after.attempted ? `${comparison.after.solved}/${comparison.after.attempted}` : '—'}
          </strong>
          <span className="comparison-sub">
            {formatPct(animatedAfterPct)}
          </span>
          {comparison.after.attempted > 0 && comparison.after.firstTrySolves != null && (
            <span className="comparison-sub">{comparison.after.firstTrySolves}/{comparison.after.attempted} on first try</span>
          )}
          <div className="progress-track progress-track-sm" aria-hidden="true">
            <div
              className={`progress-fill ${
                comparison.deltaPp !== null && comparison.deltaPp > 0
                  ? 'bar-good'
                  : comparison.deltaPp !== null && comparison.deltaPp < 0
                    ? 'bar-low'
                    : 'bar-neutral'
              }`}
              style={{ width: `${comparison.after.successPct ?? 0}%` }}
            />
          </div>
        </div>
      </div>

      <p className="comparison-footnote">
        {comparison.deltaPp === null
          ? pendingReason
          : isDemo
            ? 'Synthetic checkpoint comparison only — not a measurement of real-world learning.'
            : 'Matched on the same topic, rating band, and practice mode.'}
      </p>
    </section>
  )
}
