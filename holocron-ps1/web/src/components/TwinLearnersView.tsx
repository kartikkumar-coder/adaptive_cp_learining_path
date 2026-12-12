import { useEffect, useState } from 'react'
import { Users, ArrowRight, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react'
import { fetchDemoReport } from '../services/api'
import type { AnalysisReport } from '../types/report'

export function TwinLearnersView() {
  const [twinA, setTwinA] = useState<AnalysisReport | null>(null)
  const [twinB, setTwinB] = useState<AnalysisReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([fetchDemoReport('baseline'), fetchDemoReport('progress')])
      .then(([a, b]) => {
        if (cancelled) return
        setTwinA(a)
        setTwinB(b)
        setError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Unable to load twin learner profiles.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (loading) {
    return (
      <div className="card">
        <p className="empty-copy">Loading synthetic twin learner comparison…</p>
      </div>
    )
  }

  if (error || !twinA || !twinB) {
    return (
      <div className="card">
        <p className="empty-copy">{error ?? 'Twin learner data unavailable.'}</p>
      </div>
    )
  }

  const renderTwinCard = (
    title: string,
    subtitle: string,
    report: AnalysisReport,
    badgeText: string,
    badgeCls: string,
  ) => {
    const graphsNode = report.nodes.find((n) => n.topic === 'graphs')
    const spNode = report.nodes.find((n) => n.topic === 'shortest paths')
    return (
      <article className="card twin-card">
        <div className="card-header">
          <div>
            <div className="twin-badges">
              <span className="badge badge-demo">Synthetic profile</span>
              <span className={`badge ${badgeCls}`}>{badgeText}</span>
            </div>
            <h3>{title}</h3>
            <p className="card-subtitle">{subtitle}</p>
          </div>
        </div>

        <div className="twin-section">
          <h4>Prerequisite vs Target History</h4>
          <div className="twin-stats-row">
            <div className="stat-item">
              <span className="twin-stat-label">graphs (prereq)</span>
              <strong>
                {graphsNode ? `${graphsNode.solved}/${graphsNode.attempted} (${graphsNode.successPct ?? 0}%)` : '—'}
              </strong>
            </div>
            <div className="stat-item">
              <span className="twin-stat-label">shortest paths (target)</span>
              <strong>
                {spNode ? `${spNode.solved}/${spNode.attempted} (${spNode.successPct ?? 0}%)` : '—'}
              </strong>
            </div>
          </div>
        </div>

        <div className="twin-section">
          <h4>Diagnosed Weakness & Evidence</h4>
          <p className="twin-diagnosis">{report.diagnosis}</p>
          <ul className="evidence-list">
            {report.evidence.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>

        <div className="twin-section">
          <h4>Recommended 3-Stage Path</h4>
          <ol className="twin-path-list">
            {report.path.map((stage, i) => (
              <li key={i}>
                <span className="stage-number">Stage {i + 1}</span>
                <strong>{stage.topic}</strong>
                <span className="rating-pill">{stage.rating ?? '—'}</span>
                <span className="twin-stage-reason">{stage.reason}</span>
              </li>
            ))}
          </ol>
        </div>
      </article>
    )
  }

  return (
    <section className="twins-view" aria-labelledby="twins-heading">
      <div className="card twins-callout">
        <div className="twins-callout-head">
          <Users size={20} aria-hidden="true" className="twins-icon" />
          <div>
            <h2 id="twins-heading">Twin Learner Demonstration (Why Prerequisites Matter)</h2>
            <p className="card-subtitle">
              Both synthetic learners have identical <strong>shortest paths (1400)</strong> struggles (0/4 solved), yet receive different Stage 1 prescriptions because of their <strong>graphs (1200)</strong> prerequisite evidence.
            </p>
          </div>
        </div>

        <div className="twins-diff-banner">
          <Sparkles size={15} aria-hidden="true" />
          <span>
            <strong>Why recommendations differ:</strong> Twin A solved only 1/5 graph tasks → prescribed{' '}
            <code>{twinA.path[0]?.topic} {twinA.path[0]?.rating}</code>. Twin B passed the graph checkpoint (4/8 total, 3/3 recent) → promoted to{' '}
            <code>{twinB.path[0]?.topic} {twinB.path[0]?.rating}</code>.
          </span>
        </div>
      </div>

      <div className="twins-grid">
        {renderTwinCard(
          'Twin Learner A (Weak Prerequisite)',
          'Target: shortest paths 1400 (0/4) · Graphs 1200: 1/5',
          twinA,
          'Foundation Gap',
          'badge-low',
        )}
        {renderTwinCard(
          'Twin Learner B (Recovered Prerequisite)',
          'Target: shortest paths 1400 (0/4) · Graphs 1200: 3/3 follow-up',
          twinB,
          'Ready for Transfer',
          'badge-good',
        )}
      </div>

      <div className="card twins-footer-note">
        <div className="twin-legend-inline">
          <span>
            <AlertTriangle size={14} aria-hidden="true" /> Twin A stays on prerequisite repair
          </span>
          <ArrowRight size={14} aria-hidden="true" />
          <span>
            <CheckCircle2 size={14} aria-hidden="true" /> Twin B advances to target transfer
          </span>
        </div>
      </div>
    </section>
  )
}
