import { useMemo, useState } from 'react'
import { BarChart3, AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react'
import type { AnalysisReport, GraphNode } from '../types/report'

interface AnalyticsViewProps {
  report: AnalysisReport
}

export function AnalyticsView({ report }: AnalyticsViewProps) {
  const [hoveredTopic, setHoveredTopic] = useState<string | null>(null)

  const attemptedNodes = useMemo(
    () =>
      [...report.nodes]
        .filter((n) => n.attempted > 0)
        .sort((a, b) => (b.mastery ?? 0) - (a.mastery ?? 0)),
    [report.nodes],
  )

  const unattemptedCount = report.nodes.length - attemptedNodes.length
  const totalAttempted = attemptedNodes.reduce((s, n) => s + n.attempted, 0)
  const totalSolved = attemptedNodes.reduce((s, n) => s + n.solved, 0)
  const totalRetries = attemptedNodes.reduce((s, n) => s + n.retries, 0)
  const totalUnresolved = attemptedNodes.reduce((s, n) => s + n.unresolved7d, 0)

  const hoveredNode: GraphNode | null =
    attemptedNodes.find((n) => n.topic === hoveredTopic) ?? attemptedNodes[0] ?? null

  return (
    <section className="analytics-view" aria-labelledby="analytics-heading">
      <div className="analytics-summary-grid">
        <div className="card stat-kpi-card">
          <span className="kpi-label">Overall Solve Rate</span>
          <strong className="kpi-value">
            {totalAttempted > 0 ? `${Math.round((totalSolved / totalAttempted) * 100)}%` : '—'}
          </strong>
          <span className="kpi-sub">
            {totalSolved}/{totalAttempted} solved across {attemptedNodes.length} active topics
          </span>
        </div>

        <div className="card stat-kpi-card">
          <span className="kpi-label">Total Retries</span>
          <strong className="kpi-value">{totalRetries}</strong>
          <span className="kpi-sub">
            {totalAttempted > 0
              ? `${(totalRetries / totalAttempted).toFixed(1)} avg retries per attempt`
              : 'No attempts yet'}
          </span>
        </div>

        <div className="card stat-kpi-card">
          <span className="kpi-label">Unresolved (7d+)</span>
          <strong className="kpi-value">{totalUnresolved}</strong>
          <span className="kpi-sub">Inactivity proxy, not proof of abandonment</span>
        </div>

        <div className="card stat-kpi-card">
          <span className="kpi-label">Topics With Low / No Data</span>
          <strong className="kpi-value">
            {unattemptedCount + attemptedNodes.filter((n) => n.attempted < 3).length}
          </strong>
          <span className="kpi-sub">{unattemptedCount} unattempted · {attemptedNodes.filter((n) => n.attempted < 3).length} low sample (&lt;3)</span>
        </div>
      </div>

      {attemptedNodes.length === 0 ? (
        <div className="card">
          <p className="empty-copy">
            Insufficient historical evidence to render topic charts. Complete at least one rated problem or load the synthetic demo.
          </p>
        </div>
      ) : (
        <div className="analytics-charts-grid">
          {/* Topic Mastery Bar Chart */}
          <article className="card" aria-labelledby="mastery-chart-heading">
            <div className="card-header">
              <div>
                <h2 id="mastery-chart-heading">Topic Mastery & Sample Confidence</h2>
                <p className="card-subtitle">
                  Smoothed mastery % with exact solved/attempted counts. Topics with &lt;3 attempts are marked low-confidence.
                </p>
              </div>
              <BarChart3 size={18} aria-hidden="true" className="muted-icon" />
            </div>

            <div className="bar-chart-list">
              {attemptedNodes.map((node) => {
                const mastery = node.mastery ?? 0
                const barCls =
                  mastery >= 65 ? 'bar-good' : mastery >= 40 ? 'bar-warn' : 'bar-low'
                return (
                  <button
                    key={node.topic}
                    type="button"
                    className={`bar-chart-row ${hoveredNode?.topic === node.topic ? 'is-focused' : ''}`}
                    onMouseEnter={() => setHoveredTopic(node.topic)}
                    onFocus={() => setHoveredTopic(node.topic)}
                  >
                    <div className="bar-row-head">
                      <span className="bar-topic-name">{node.topic}</span>
                      <span className="bar-row-nums">
                        {mastery}% · {node.solved}/{node.attempted}
                        {node.attempted < 3 && (
                          <span className="low-sample-tag" title="Fewer than 3 attempts">
                            Low sample
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="progress-track progress-track-sm">
                      <div className={`progress-fill ${barCls}`} style={{ width: `${mastery}%` }} />
                    </div>
                  </button>
                )
              })}
            </div>
          </article>

          {/* Retry Frequency & Solve Rate Breakdown */}
          <article className="card" aria-labelledby="retry-chart-heading">
            <div className="card-header">
              <div>
                <h2 id="retry-chart-heading">Solve Accuracy vs Retry Load</h2>
                <p className="card-subtitle">
                  Inspect how retries and unresolved tasks distribute across attempted topics.
                </p>
              </div>
              <RotateCcw size={18} aria-hidden="true" className="muted-icon" />
            </div>

            {hoveredNode && (
              <div className="chart-tooltip-card">
                <strong className="tooltip-topic">{hoveredNode.topic}</strong>
                <div className="tooltip-metrics">
                  <span>
                    <CheckCircle2 size={13} aria-hidden="true" /> Solve rate:{' '}
                    {hoveredNode.successPct !== null ? `${hoveredNode.successPct}%` : '—'}
                  </span>
                  <span>
                    <RotateCcw size={13} aria-hidden="true" /> Retries: {hoveredNode.retries}
                  </span>
                  <span>
                    <AlertTriangle size={13} aria-hidden="true" /> Unresolved: {hoveredNode.unresolved7d}
                  </span>
                </div>
              </div>
            )}

            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th scope="col">Topic</th>
                    <th scope="col">Solved</th>
                    <th scope="col">Accuracy</th>
                    <th scope="col">Retries</th>
                    <th scope="col">Est. Retry Span</th>
                  </tr>
                </thead>
                <tbody>
                  {attemptedNodes.map((n) => (
                    <tr key={n.topic}>
                      <td className="td-topic">{n.topic}</td>
                      <td>
                        {n.solved}/{n.attempted}
                      </td>
                      <td>{n.successPct !== null ? `${n.successPct}%` : '—'}</td>
                      <td>{n.retries}</td>
                      <td>{n.meanRetryMinutes !== null ? `~${n.meanRetryMinutes}m` : 'Unavailable'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      )}
    </section>
  )
}
