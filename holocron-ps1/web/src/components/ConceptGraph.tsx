import { useMemo, useState } from 'react'
import { GitBranch, List, Clock, RotateCcw, AlertCircle, CheckCircle2 } from 'lucide-react'
import type { AnalysisReport, ConceptEdge, GraphNode } from '../types/report'
import { useCountUp } from '../hooks/useCountUp'

interface ConceptGraphProps {
  report: AnalysisReport
  nodes: GraphNode[]
  edges: ConceptEdge[]
  selectedTopic: string
  onSelectTopic: (topic: string) => void
}

function getMasteryTone(node: GraphNode): {
  label: string
  toneClass: string
  stroke: string
  fill: string
  barClass: string
} {
  if (node.attempted === 0 || node.mastery === null) {
    return {
      label: 'No data',
      toneClass: 'badge-neutral',
      stroke: 'var(--node-neutral-stroke)',
      fill: 'var(--node-neutral-fill)',
      barClass: 'bar-neutral',
    }
  }
  if (node.mastery >= 65) {
    return {
      label: 'On track',
      toneClass: 'badge-good',
      stroke: 'var(--node-good-stroke)',
      fill: 'var(--node-good-fill)',
      barClass: 'bar-good',
    }
  }
  if (node.mastery >= 40) {
    return {
      label: 'Developing',
      toneClass: 'badge-warn',
      stroke: 'var(--node-warn-stroke)',
      fill: 'var(--node-warn-fill)',
      barClass: 'bar-warn',
    }
  }
  return {
    label: 'Needs focus',
    toneClass: 'badge-low',
    stroke: 'var(--node-low-stroke)',
    fill: 'var(--node-low-fill)',
    barClass: 'bar-low',
  }
}

interface PositionedNode {
  node: GraphNode
  x: number
  y: number
}

function layoutGraph(nodes: GraphNode[], edges: ConceptEdge[]) {
  if (nodes.length === 0) return { positioned: [], width: 520, height: 180 }

  // Compute topological depth so prerequisites appear on the left and targets on the right
  const depth = new Map<string, number>()
  for (const n of nodes) depth.set(n.topic, 0)

  for (let pass = 0; pass < nodes.length; pass++) {
    for (const [from, to] of edges) {
      const nextDepth = (depth.get(from) ?? 0) + 1
      if (nextDepth > (depth.get(to) ?? 0)) {
        depth.set(to, nextDepth)
      }
    }
  }

  const columns = new Map<number, GraphNode[]>()
  for (const n of nodes) {
    const col = depth.get(n.topic) ?? 0
    const list = columns.get(col) ?? []
    list.push(n)
    columns.set(col, list)
  }

  const colCount = Math.max(1, columns.size)
  const colSpacing = 220
  const nodeWidth = 176
  const nodeHeight = 86
  const padX = 24
  const padY = 24

  let maxRows = 1
  for (const list of columns.values()) {
    if (list.length > maxRows) maxRows = list.length
  }

  const rowSpacing = 112
  const width = Math.max(460, padX * 2 + (colCount - 1) * colSpacing + nodeWidth)
  const height = Math.max(160, padY * 2 + (maxRows - 1) * rowSpacing + nodeHeight)

  const positioned: PositionedNode[] = []
  for (const [col, list] of columns.entries()) {
    const colHeight = (list.length - 1) * rowSpacing + nodeHeight
    const startY = (height - colHeight) / 2
    list.forEach((node, idx) => {
      positioned.push({
        node,
        x: padX + col * colSpacing,
        y: startY + idx * rowSpacing,
      })
    })
  }

  return { positioned, width, height, nodeWidth, nodeHeight }
}

export function ConceptGraph({
  report,
  nodes,
  edges,
  selectedTopic,
  onSelectTopic,
}: ConceptGraphProps) {
  const [viewMode, setViewMode] = useState<'route' | 'graph' | 'list'>(report.target ? 'route' : 'graph')
  const route = [...(report.checks ?? [])].reverse().map(c => ({
    ...c, goal: false,
  }))
  if (report.target) route.push({
    ...report.target, goal: true, ready: false,
    attempted: report.transfer?.before.attempted ?? 0, solved: report.transfer?.before.solved ?? 0,
    fresh: 0, lastThreeSolved: 0,
  })

  const layout = useMemo(() => layoutGraph(nodes, edges), [nodes, edges])
  const nodeByTopic = useMemo(() => {
    const map = new Map<string, PositionedNode>()
    for (const item of layout.positioned) {
      map.set(item.node.topic, item)
    }
    return map
  }, [layout.positioned])

  const selectedNode =
    nodes.find((n) => n.topic === selectedTopic) ?? nodes[0] ?? null

  const animatedSuccessPct = useCountUp(selectedNode?.successPct ?? null)
  const animatedMastery = useCountUp(selectedNode?.mastery ?? null)

  if (nodes.length === 0) {
    return (
      <section className="card" aria-labelledby="graph-heading">
        <div className="card-header">
          <h2 id="graph-heading">Concept Prerequisite Map</h2>
        </div>
        <p className="empty-copy">No concept nodes were returned for this profile yet.</p>
      </section>
    )
  }

  return (
    <section className="card" aria-labelledby="graph-heading">
      <div className="card-header" style={{flexWrap: 'wrap'}}>
        <div>
          <h2 id="graph-heading">Concept Prerequisite Map</h2>
          <p className="card-subtitle">
            Select a step for its full history. Map shows all {nodes.length} concepts.
          </p>
        </div>

        <div className="segmented-control" role="group" aria-label="Graph view mode">
          {route.length > 0 && (
            <button type="button" className={`seg-btn ${viewMode === 'route' ? 'is-active' : ''}`}
              onClick={() => { setViewMode('route'); onSelectTopic(report.path[0]?.topic ?? route[0].topic) }}
              aria-pressed={viewMode === 'route'}>My path</button>
          )}
          <button
            type="button"
            className={`seg-btn ${viewMode === 'graph' ? 'is-active' : ''}`}
            onClick={() => setViewMode('graph')}
            aria-pressed={viewMode === 'graph'}
          >
            <GitBranch size={14} aria-hidden="true" />
            Map
          </button>
          <button
            type="button"
            className={`seg-btn ${viewMode === 'list' ? 'is-active' : ''}`}
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
          >
            <List size={14} aria-hidden="true" />
            List
          </button>
        </div>
      </div>

      {viewMode === 'route' ? (
        <ol className="focus-route" aria-label="Recommended concept sequence">
          {route.map((step, i) => {
            const next = route[i+1]
            const relation = report.edgeReasons?.find(e => e.from === step.topic && e.to === next?.topic)
            const current = report.path[0]?.topic === step.topic
            return <li key={step.topic}>
              <button type="button" aria-pressed={selectedNode?.topic === step.topic}
                onClick={() => onSelectTopic(step.topic)}>
                <span className="route-label">{step.goal ? 'Goal' : 'Prerequisite'}</span>
                <strong>{step.topic}</strong>
                {current ? <span className="badge badge-neutral">Next · {report.path[0].rating}</span>
                  : step.ready ? <span className="badge badge-good">Ready to advance</span> : null}
                <span className="route-score">
                  {step.attempted ? `Baseline · ${step.solved}/${step.attempted} solved at ${step.rating} in ${step.mode}`
                    : 'No matched baseline attempts'}
                </span>
                {step.fresh > 0 && <span className="route-score">
                  Recent practice · {step.lastThreeSolved}/{Math.min(3,step.fresh)} solved at {step.rating}
                </span>}
              </button>
              {relation && <p><span aria-hidden="true">↓</span>{relation.reason}</p>}
            </li>
          })}
        </ol>
      ) : viewMode === 'graph' ? (
        <div className="graph-canvas-wrap">
          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="concept-svg"
            role="group"
            aria-label={`Prerequisite graph with ${nodes.length} concepts and ${edges.length} directed edges`}
          >
            <defs>
              <marker
                id="arrow-head"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--graph-edge)" />
              </marker>
              <marker
                id="arrow-head-active"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--indigo)" />
              </marker>
            </defs>

            {edges.map(([from, to]) => {
              const source = nodeByTopic.get(from)
              const target = nodeByTopic.get(to)
              if (!source || !target) return null
              const isConnected =
                selectedNode?.topic === from || selectedNode?.topic === to
              const x1 = source.x + (layout.nodeWidth ?? 176)
              const y1 = source.y + (layout.nodeHeight ?? 86) / 2
              const x2 = target.x - 4
              const y2 = target.y + (layout.nodeHeight ?? 86) / 2
              const midX = (x1 + x2) / 2
              return (
                <path
                  key={`${from}->${to}`}
                  d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  className="svg-edge-path"
                  stroke={isConnected ? 'var(--indigo)' : 'var(--graph-edge)'}
                  strokeWidth={isConnected ? '2.4' : '1.8'}
                  markerEnd={isConnected ? 'url(#arrow-head-active)' : 'url(#arrow-head)'}
                />
              )
            })}

            {layout.positioned.map(({ node, x, y }) => {
              const isSelected = selectedNode?.topic === node.topic
              const tone = getMasteryTone(node)
              const w = layout.nodeWidth ?? 176
              const h = layout.nodeHeight ?? 86
              return (
                <g
                  key={node.topic}
                  transform={`translate(${x}, ${y})`}
                  className={`svg-node-group ${isSelected ? 'is-selected' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${node.topic}: ${node.solved} of ${node.attempted} solved, status ${tone.label}`}
                  onClick={() => onSelectTopic(node.topic)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelectTopic(node.topic)
                    }
                  }}
                >
                  <rect
                    width={w}
                    height={h}
                    rx="12"
                    fill={tone.fill}
                    stroke={isSelected ? 'var(--indigo)' : tone.stroke}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <text
                    x="14"
                    y="26"
                    className="svg-node-title"
                    fill="var(--text)"
                  >
                    {node.topic}
                  </text>
                  <text
                    x="14"
                    y="48"
                    className="svg-node-meta"
                    fill="var(--text-muted)"
                  >
                    {node.solved}/{node.attempted} solved ·{' '}
                    {node.successPct !== null ? `${node.successPct}%` : '—'}
                  </text>
                  <text
                    x="14"
                    y="69"
                    className="svg-node-status"
                    fill={tone.stroke}
                  >
                    {tone.label}
                    {node.mastery !== null ? ` (${node.mastery}%)` : ''}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      ) : (
        <ul className="concept-list" aria-label="Concepts">
          {nodes.map((node) => {
            const isSelected = selectedNode?.topic === node.topic
            const tone = getMasteryTone(node)
            const prereqs = edges
              .filter(([, target]) => target === node.topic)
              .map(([source]) => source)
            return (
              <li key={node.topic}>
                <button
                  type="button"
                  className={`concept-list-btn ${isSelected ? 'is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectTopic(node.topic)}
                >
                  <div className="concept-list-top">
                    <span className="concept-name">{node.topic}</span>
                    <span className={`badge ${tone.toneClass}`}>{tone.label}</span>
                  </div>
                  <div className="concept-list-meta">
                    <span>
                      {node.solved}/{node.attempted} solved
                    </span>
                    <span>
                      Mastery: {node.mastery !== null ? `${node.mastery}%` : 'Unknown'}
                    </span>
                    {prereqs.length > 0 && (
                      <span>Builds on: {prereqs.join(', ')}</span>
                    )}
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selectedNode && (
        <div className="concept-detail" aria-live="polite">
          <div className="concept-detail-header">
            <h3>{selectedNode.topic} · All ratings</h3>
            <span className={`badge ${getMasteryTone(selectedNode).toneClass}`}>
              {getMasteryTone(selectedNode).label}
              {animatedMastery !== null ? ` · ${animatedMastery}% mastery` : ''}
            </span>
          </div>

          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={selectedNode.mastery ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${selectedNode.topic} mastery`}
          >
            <div
              className={`progress-fill ${getMasteryTone(selectedNode).barClass}`}
              style={{ width: `${selectedNode.mastery ?? 0}%` }}
            />
          </div>

          <dl className="stat-grid">
            <div className="stat-item">
              <dt>
                <CheckCircle2 size={14} aria-hidden="true" />
                Solve rate
              </dt>
              <dd>
                {animatedSuccessPct !== null
                  ? `${animatedSuccessPct}% (${selectedNode.solved}/${selectedNode.attempted})`
                  : 'No attempts yet'}
              </dd>
            </div>
            <div className="stat-item">
              <dt>
                <RotateCcw size={14} aria-hidden="true" />
                Retries
              </dt>
              <dd>{selectedNode.retries}</dd>
            </div>
            <div className="stat-item">
              <dt>
                <AlertCircle size={14} aria-hidden="true" />
                Pending / unresolved (7d+)
              </dt>
              <dd>{selectedNode.unresolved7d}</dd>
            </div>
            <div className="stat-item">
              <dt>
                <Clock size={14} aria-hidden="true" />
                Estimated retry span
              </dt>
              <dd>
                {selectedNode.meanRetryMinutes !== null
                  ? `~${selectedNode.meanRetryMinutes} min`
                  : 'Unavailable'}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  )
}
