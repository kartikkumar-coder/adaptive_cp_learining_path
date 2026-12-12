import { ArrowRight, TrendingUp, TrendingDown, Minus } from 'lucide-react'
import type { ComparisonReport } from '../types/report'

interface ComparisonCardProps {
  comparison: ComparisonReport | null
  isDemo: boolean
}

function formatPct(pct: number | null): string {
  return pct !== null ? `${pct}%` : 'Pending'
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

  const delta = formatDelta(comparison.deltaPp)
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
            {comparison.before.solved}/{comparison.before.attempted}
          </strong>
          <span className="comparison-sub">
            {formatPct(comparison.before.successPct)} solved
          </span>
        </div>

        <ArrowRight className="comparison-arrow" size={18} aria-hidden="true" />

        <div className="comparison-box">
          <span className="comparison-label">After plan</span>
          <strong className="comparison-value">
            {comparison.after.solved}/{comparison.after.attempted}
          </strong>
          <span className="comparison-sub">
            {formatPct(comparison.after.successPct)} solved
          </span>
        </div>
      </div>

      <p className="comparison-footnote">
        {comparison.deltaPp === null
          ? 'Waiting for at least one matched follow-up attempt to compute a percentage-point change.'
          : isDemo
            ? 'Synthetic checkpoint comparison only — not a measurement of real-world learning.'
            : 'Matched on the same topic, rating band, and practice mode.'}
      </p>
    </section>
  )
}
