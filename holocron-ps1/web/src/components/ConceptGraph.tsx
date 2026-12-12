import { useMemo, useRef, useState } from 'react'
import {
  GitBranch,
  List,
  Clock,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Search,
  ArrowRight,
  Compass,
} from 'lucide-react'
import type { AnalysisReport, ConceptEdge, GraphNode } from '../types/report'
import { useCountUp } from '../hooks/useCountUp'

interface ConceptGraphProps {
  report: AnalysisReport
  selectedTopic: string
  onSelectTopic: (topic: string) => void
}

type StatusFilter = 'all' | 'low' | 'warn' | 'good' | 'neutral'
type GraphScope = 'all' | 'path'

function getToneKey(node: GraphNode): 'neutral' | 'good' | 'warn' | 'low' {
  if (node.attempted === 0 || node.mastery === null) return 'neutral'
  if (node.mastery >= 65) return 'good'
  if (node.mastery >= 40) return 'warn'
  return 'low'
}

function getMasteryTone(node: GraphNode): {
  key: 'neutral' | 'good' | 'warn' | 'low'
  label: string
  toneClass: string
  stroke: string
  fill: string
  barClass: string
} {
  const key = getToneKey(node)
  if (key === 'neutral') {
    return {
      key,
      label: 'No data',
      toneClass: 'badge-neutral',
      stroke: 'var(--node-neutral-stroke)',
      fill: 'var(--node-neutral-fill)',
      barClass: 'bar-neutral',
    }
  }
  if (key === 'good') {
    return {
      key,
      label: 'On track',
      toneClass: 'badge-good',
      stroke: 'var(--node-good-stroke)',
      fill: 'var(--node-good-fill)',
      barClass: 'bar-good',
    }
  }
  if (key === 'warn') {
    return {
      key,
      label: 'Developing',
      toneClass: 'badge-warn',
      stroke: 'var(--node-warn-stroke)',
      fill: 'var(--node-warn-fill)',
      barClass: 'bar-warn',
    }
  }
  return {
    key,
    label: 'Needs focus',
    toneClass: 'badge-low',
    stroke: 'var(--node-low-stroke)',
    fill: 'var(--node-low-fill)',
    barClass: 'bar-low',
  }
}

function getConfidenceLabel(attempted: number): { label: string; cls: string } {
  if (attempted === 0) return { label: 'No evidence', cls: 'badge-neutral' }
  if (attempted < 3) return { label: `Low confidence (${attempted} attempts)`, cls: 'badge-warn' }
  if (attempted < 5) return { label: `Moderate confidence (${attempted} attempts)`, cls: 'badge-neutral' }
  return { label: `High confidence (${attempted} attempts)`, cls: 'badge-good' }
}

interface PositionedNode {
  node: GraphNode
  x: number
  y: number
}

function layoutGraph(nodes: GraphNode[], edges: ConceptEdge[]) {
  if (nodes.length === 0) {
    return { positioned: [] as PositionedNode[], width: 520, height: 180, nodeWidth: 184, nodeHeight: 88 }
  }

  const nodeSet = new Set(nodes.map((n) => n.topic))
  const depth = new Map<string, number>()
  for (const n of nodes) depth.set(n.topic, 0)

  for (let pass = 0; pass < nodes.length; pass++) {
    for (const [from, to] of edges) {
      if (!nodeSet.has(from) || !nodeSet.has(to)) continue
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
  const nodeWidth = 184
  const nodeHeight = 88
  const colSpacing = 236
  const rowSpacing = 108
  const padX = 28
  const padY = 28

  let maxRows = 1
  for (const list of columns.values()) {
    if (list.length > maxRows) maxRows = list.length
  }

  const width = Math.max(520, padX * 2 + (colCount - 1) * colSpacing + nodeWidth)
  const height = Math.max(200, padY * 2 + (maxRows - 1) * rowSpacing + nodeHeight)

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
  selectedTopic,
  onSelectTopic,
}: ConceptGraphProps) {
  const { nodes, edges, edgeReasons = [], path, target, checks = [], transfer } = report
  const [mode, setViewMode] = useState<'route' | 'graph' | 'list'>(target ? 'route' : 'graph')
  const route = [
    ...checks.slice().reverse().map(check => ({ ...check, goal: false })),
    ...(target ? [{
      ...target, goal: true, ready: false, fresh: 0, lastThreeSolved: 0,
      attempted: transfer?.before.attempted ?? 0, solved: transfer?.before.solved ?? 0,
    }] : []),
  ]
  const viewMode = mode === 'route' && !route.length ? 'graph' : mode
  const [scope, setScope] = useState<GraphScope>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Zoom & Pan state
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  })

  const pathTopics = useMemo(() => {
    const set = new Set<string>()
    if (target?.topic) set.add(target.topic)
    for (const s of path) set.add(s.topic)
    // Include upstream prerequisites of path/target topics
    let added = true
    while (added) {
      added = false
      for (const [from, to] of edges) {
        if (set.has(to) && !set.has(from)) {
          set.add(from)
          added = true
        }
      }
    }
    return set
  }, [edges, path, target])

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return nodes.filter((n) => {
      if (scope === 'path' && pathTopics.size > 0 && !pathTopics.has(n.topic)) return false
      if (statusFilter !== 'all' && getToneKey(n) !== statusFilter) return false
      if (q && !n.topic.toLowerCase().includes(q)) return false
      return true
    })
  }, [nodes, scope, pathTopics, statusFilter, searchQuery])

  const visibleTopicSet = useMemo(() => new Set(filteredNodes.map((n) => n.topic)), [filteredNodes])
  const filteredEdges = useMemo(
    () => edges.filter(([a, b]) => visibleTopicSet.has(a) && visibleTopicSet.has(b)),
    [edges, visibleTopicSet],
  )

  const layout = useMemo(() => layoutGraph(filteredNodes, filteredEdges), [filteredNodes, filteredEdges])
  const nodeByTopic = useMemo(() => {
    const map = new Map<string, PositionedNode>()
    for (const item of layout.positioned) {
      map.set(item.node.topic, item)
    }
    return map
  }, [layout.positioned])

  const selectedNode =
    nodes.find((n) => n.topic === selectedTopic) ?? filteredNodes[0] ?? nodes[0] ?? null

  const upstreamEdges = useMemo(
    () =>
      selectedNode
        ? edges
            .filter(([, to]) => to === selectedNode.topic)
            .map(([from, to]) => ({
              from,
              to,
              reason: edgeReasons.find((r) => r.from === from && r.to === to)?.reason,
            }))
        : [],
    [edges, edgeReasons, selectedNode],
  )

  const downstreamEdges = useMemo(
    () =>
      selectedNode
        ? edges
            .filter(([from]) => from === selectedNode.topic)
            .map(([from, to]) => ({
              from,
              to,
              reason: edgeReasons.find((r) => r.from === from && r.to === to)?.reason,
            }))
        : [],
    [edges, edgeReasons, selectedNode],
  )

  const animatedSuccessPct = useCountUp(selectedNode?.successPct ?? null)
  const animatedMastery = useCountUp(selectedNode?.mastery ?? null)

  const handleFitToScreen = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 4) return
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.1 : -0.1
    setZoom((z) => Math.min(2.2, Math.max(0.45, Number((z + delta).toFixed(2)))))
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.svg-node-group')) return
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    })
  }

  const handlePointerUp = () => {
    dragRef.current.active = false
  }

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

  const confidence = selectedNode ? getConfidenceLabel(selectedNode.attempted) : null

  return (
    <section className="card graph-section" aria-labelledby="graph-heading">
      <div className="card-header">
        <div>
          <h2 id="graph-heading">Concept Knowledge Graph</h2>
          <p className="card-subtitle">
            {nodes.length} topics · {edges.length} prerequisite dependencies · {viewMode === 'route' ? 'Select a step for its full history.' : 'Select a topic to inspect it.'}
          </p>
        </div>

        <div className="graph-header-controls">
          {viewMode !== 'route' && (
            <div className="segmented-control" role="group" aria-label="Graph scope">
              <button
                type="button"
                className={`seg-btn ${scope === 'all' ? 'is-active' : ''}`}
                onClick={() => setScope('all')}
                aria-pressed={scope === 'all'}
              >
                Full Graph
              </button>
              <button
                type="button"
                className={`seg-btn ${scope === 'path' ? 'is-active' : ''}`}
                onClick={() => setScope('path')}
                aria-pressed={scope === 'path'}
              >
                <Compass size={13} aria-hidden="true" />
                Path Focus
              </button>
            </div>
          )}

          <div className="segmented-control" role="group" aria-label="Graph view mode">
            {route.length > 0 && (
              <button type="button" className={`seg-btn ${viewMode === 'route' ? 'is-active' : ''}`}
                onClick={() => { setViewMode('route'); onSelectTopic(path[0]?.topic ?? route[0].topic) }}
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
                {current ? <span className="badge badge-neutral">Next · {path[0].rating ?? "—"}</span>
                  : step.ready ? <span className="badge badge-good">Ready to advance</span> : null}
                <span className="route-score">
                  {step.attempted ? `Baseline · ${step.solved}/${step.attempted} solved at ${step.rating ?? '—'} in ${step.mode}`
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
      ) : (
        <>
          {/* Search, Filter & Legend Toolbar */}
          <div className="graph-toolbar">
            <div className="graph-search-wrap">
              <Search size={14} aria-hidden="true" className="graph-search-icon" />
              <label htmlFor="graph-topic-search" className="visually-hidden">
                Search topics
              </label>
              <input
                id="graph-topic-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter topics (e.g. graphs, dp, math)…"
                className="graph-search-input"
              />
            </div>

            <div className="graph-filter-chips" role="group" aria-label="Filter by mastery status">
              {(
                [
                  ['all', 'All'],
                  ['low', 'Needs focus'],
                  ['warn', 'Developing'],
                  ['good', 'On track'],
                  ['neutral', 'No data'],
                ] as Array<[StatusFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-chip ${statusFilter === key ? 'is-active' : ''}`}
                  onClick={() => setStatusFilter(key)}
                  aria-pressed={statusFilter === key}
                >
                  {label}
                </button>
              ))}
            </div>

            {viewMode === 'graph' && (
              <div className="zoom-controls" role="group" aria-label="Graph zoom controls">
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
                  aria-label="Zoom out"
                  title="Zoom out"
                >
                  <ZoomOut size={15} aria-hidden="true" />
                </button>
                <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                  aria-label="Zoom in"
                  title="Zoom in"
                >
                  <ZoomIn size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={handleFitToScreen}
                  aria-label="Fit to screen"
                  title="Fit to screen"
                >
                  <Maximize2 size={14} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Legend */}
          <div className="graph-legend" aria-label="Graph legend">
            <span className="legend-item">
              <span className="legend-dot dot-good" /> On track (65%+)
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-warn" /> Developing (40–64%)
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-low" /> Needs focus (&lt;40%)
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-neutral" /> No evidence
            </span>
            <span className="legend-item">
              <span className="legend-line" /> Prerequisite → Target
            </span>
          </div>

          {filteredNodes.length === 0 ? (
            <p className="empty-copy">No topics match the current search or status filter.</p>
          ) : viewMode === 'graph' ? (
            <div
              className="graph-canvas-wrap graph-pan-surface"
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <svg
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                className="concept-svg"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
                role="group"
                aria-label={`Prerequisite graph showing ${filteredNodes.length} concepts and ${filteredEdges.length} directed edges`}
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

                {filteredEdges.map(([from, to]) => {
                  const source = nodeByTopic.get(from)
                  const targetNode = nodeByTopic.get(to)
                  if (!source || !targetNode) return null
                  const isConnected = selectedNode?.topic === from || selectedNode?.topic === to
                  const x1 = source.x + layout.nodeWidth
                  const y1 = source.y + layout.nodeHeight / 2
                  const x2 = targetNode.x - 4
                  const y2 = targetNode.y + layout.nodeHeight / 2
                  const midX = (x1 + x2) / 2
                  return (
                    <path
                      key={`${from}->${to}`}
                      d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      className="svg-edge-path"
                      stroke={isConnected ? 'var(--indigo)' : 'var(--graph-edge)'}
                      strokeWidth={isConnected ? '2.5' : '1.75'}
                      opacity={selectedNode && !isConnected ? 0.45 : 1}
                      markerEnd={isConnected ? 'url(#arrow-head-active)' : 'url(#arrow-head)'}
                    />
                  )
                })}

                {layout.positioned.map(({ node, x, y }) => {
                  const isSelected = selectedNode?.topic === node.topic
                  const isTargetTopic = target?.topic === node.topic
                  const tone = getMasteryTone(node)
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
                        width={layout.nodeWidth}
                        height={layout.nodeHeight}
                        rx="12"
                        fill={tone.fill}
                        stroke={isSelected ? 'var(--indigo)' : tone.stroke}
                        strokeWidth={isSelected ? 2.6 : 1.5}
                      />
                      {isTargetTopic && (
                        <rect
                          x={layout.nodeWidth - 54}
                          y="8"
                          width="46"
                          height="16"
                          rx="8"
                          fill="var(--indigo)"
                        />
                      )}
                      {isTargetTopic && (
                        <text x={layout.nodeWidth - 31} y="19" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="700">
                          TARGET
                        </text>
                      )}
                      <text x="14" y="27" className="svg-node-title" fill="var(--text)">
                        {node.topic}
                      </text>
                      <text x="14" y="49" className="svg-node-meta" fill="var(--text-muted)">
                        {node.solved}/{node.attempted} solved ·{' '}
                        {node.successPct !== null ? `${node.successPct}%` : '—'}
                      </text>
                      <text x="14" y="70" className="svg-node-status" fill={tone.stroke}>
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
              {filteredNodes.map((node) => {
                const isSelected = selectedNode?.topic === node.topic
                const tone = getMasteryTone(node)
                const prereqs = edges.filter(([, to]) => to === node.topic).map(([source]) => source)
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
                        {prereqs.length > 0 && <span>Builds on: {prereqs.join(', ')}</span>}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

        </>
      )}

      {selectedNode && (
        <div className="concept-detail" aria-live="polite">
          <div className="concept-detail-header">
            <div className="concept-detail-title-group">
              <h3>{selectedNode.topic} · All ratings</h3>
              {confidence && <span className={`badge ${confidence.cls}`}>{confidence.label}</span>}
            </div>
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

          {(upstreamEdges.length > 0 || downstreamEdges.length > 0) && (
            <div className="dependency-box">
              {upstreamEdges.length > 0 && (
                <div className="dependency-group">
                  <span className="dependency-label">Prerequisites:</span>
                  <ul className="dependency-list">
                    {upstreamEdges.map((dep) => (
                      <li key={`${dep.from}->${dep.to}`}>
                        <button
                          type="button"
                          className="dep-jump-btn"
                          onClick={() => onSelectTopic(dep.from)}
                        >
                          {dep.from}
                        </button>
                        <ArrowRight size={12} aria-hidden="true" />
                        <span>{dep.reason ?? 'Recommended foundation before advancing.'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {downstreamEdges.length > 0 && (
                <div className="dependency-group">
                  <span className="dependency-label">Unlocks / prepares for:</span>
                  <ul className="dependency-list">
                    {downstreamEdges.map((dep) => (
                      <li key={`${dep.from}->${dep.to}`}>
                        <button
                          type="button"
                          className="dep-jump-btn"
                          onClick={() => onSelectTopic(dep.to)}
                        >
                          {dep.to}
                        </button>
                        <ArrowRight size={12} aria-hidden="true" />
                        <span>{dep.reason ?? 'Builds on this concept.'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
