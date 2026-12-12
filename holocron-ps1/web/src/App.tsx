import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Compass,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ExternalLink,
  BookOpen,
  Lock,
  WifiOff,
  Activity,
  Clock,
  LayoutDashboard,
  GitBranch,
  Calendar,
  BarChart3,
  Users,
  Presentation,
  Target,
} from 'lucide-react'
import { ApiError, fetchDemoReport, fetchHealthStatus, fetchProfileReport } from './services/api'
import { restoreSession } from './services/googleAuth'
import type { AnalysisReport, DemoScenario, GoogleUser, NormalizedHealth } from './types/report'
import { GoogleAuthControl } from './components/GoogleAuthControl'
import { ConceptGraph } from './components/ConceptGraph'
import { LearningPath } from './components/LearningPath'
import { ComparisonCard } from './components/ComparisonCard'
import { ThemeControl } from './components/ThemeControl'
import { WeeklyRoadmap } from './components/WeeklyRoadmap'
import { AnalyticsView } from './components/AnalyticsView'
import { TwinLearnersView } from './components/TwinLearnersView'
import { PresentationGuide, type NavTab } from './components/PresentationGuide'

const HANDLE_REGEX = /^[A-Za-z0-9_.-]{3,24}$/
const ANALYZED_HANDLES_KEY = 'holocron.analyzed.handles.v1'
const VALID_TABS: NavTab[] = ['overview', 'graph', 'roadmap', 'analytics', 'twins']

type ActiveSourceMode =
  | { kind: 'demo'; scenario: DemoScenario }
  | { kind: 'profile'; handle: string; offline?: boolean }

function getInitialTab(): NavTab {
  const hash = window.location.hash.replace('#', '') as NavTab
  return VALID_TABS.includes(hash) ? hash : 'overview'
}

function loadRememberedHandles(): string[] {
  try {
    const raw = localStorage.getItem(ANALYZED_HANDLES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === 'string') : []
  } catch {
    return []
  }
}

function rememberAnalyzedHandle(handle: string): string[] {
  const normalized = handle.trim().toLowerCase()
  const existing = loadRememberedHandles()
  if (existing.includes(normalized)) return existing
  const next = [normalized, ...existing].slice(0, 20)
  try {
    localStorage.setItem(ANALYZED_HANDLES_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota errors
  }
  return next
}

function formatAsOf(asOf?: string | number | null): string {
  if (!asOf) return 'Unknown timestamp'
  const date = new Date(asOf)
  if (Number.isNaN(date.getTime())) return String(asOf)
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function validateHandle(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return 'Enter a Codeforces handle (3–24 characters).'
  if (!HANDLE_REGEX.test(trimmed)) {
    return 'Handles may only contain letters, numbers, underscores, hyphens, or dots (3–24 chars).'
  }
  return null
}

export default function App() {
  const [user, setUser] = useState<GoogleUser | null>(null)
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab)
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideStep, setGuideStep] = useState(0)

  const [handleInput, setHandleInput] = useState('')
  const [handleTouched, setHandleTouched] = useState(false)
  const [handleError, setHandleError] = useState<string | null>(null)

  const [mode, setMode] = useState<ActiveSourceMode>({ kind: 'demo', scenario: 'baseline' })
  const [report, setReport] = useState<AnalysisReport | null>(null)
  const [selectedTopic, setSelectedTopic] = useState<string>('')
  const [loading, setLoading] = useState<boolean>(true)
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [health, setHealth] = useState<NormalizedHealth | null>(null)
  const [rememberedHandles, setRememberedHandles] = useState<string[]>(() => loadRememberedHandles())
  const [announcement, setAnnouncement] = useState<string>('')

  const abortRef = useRef<AbortController | null>(null)

  const switchTab = useCallback((tab: NavTab) => {
    setActiveTab(tab)
    if (window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, '', `#${tab}`)
    }
  }, [])

  const checkHealth = useCallback(async () => {
    try {
      const status = await fetchHealthStatus()
      setHealth(status)
    } catch {
      // Ignore abort
    }
  }, [])

  const loadReport = useCallback(async (target: ActiveSourceMode) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setLoading(true)
    setApiError(null)
    setMode(target)

    try {
      const data =
        target.kind === 'demo'
          ? await fetchDemoReport(target.scenario, controller.signal)
          : await fetchProfileReport(target.handle, {
              offline: target.offline,
              signal: controller.signal,
            })

      setReport(data)
      if (target.kind === 'profile' && data.source !== 'synthetic') {
        setRememberedHandles(rememberAnalyzedHandle(data.handle || target.handle))
      }
      setSelectedTopic((prev) => {
        if (prev && data.nodes.some((n) => n.topic === prev)) return prev
        return data.path[0]?.topic ?? data.nodes[0]?.topic ?? ''
      })

      if (target.kind === 'demo') {
        const label =
          target.scenario === 'progress'
            ? 'Replayed three successful attempts. Recommendation updated.'
            : target.scenario === 'struggle'
              ? 'Replayed three unsuccessful attempts. Recommendation adjusted.'
              : 'Loaded baseline synthetic demo.'
        setAnnouncement(label)
      } else if (target.offline || data.meta?.stale || data.meta?.offline) {
        setAnnouncement(`Loaded offline cached snapshot for ${data.handle}.`)
      } else {
        setAnnouncement(`Loaded adaptive learning path for ${data.handle}.`)
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (err instanceof ApiError) {
        setApiError(err)
        if (target.kind === 'profile') {
          setReport(null)
        }
      } else {
        setApiError(
          new ApiError('An unexpected error occurred while loading the report.', 500, 'server_error'),
        )
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    restoreSession().then((restored) => {
      if (restored) setUser(restored)
    })
    checkHealth()
    loadReport({ kind: 'demo', scenario: 'baseline' })
    const onHashChange = () => setActiveTab(getInitialTab())
    window.addEventListener('hashchange', onHashChange)
    return () => {
      abortRef.current?.abort()
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [checkHealth, loadReport])

  const handleAnalyzeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setHandleTouched(true)
    const validation = validateHandle(handleInput)
    setHandleError(validation)
    if (validation) return
    loadReport({ kind: 'profile', handle: handleInput.trim() })
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value
    setHandleInput(next)
    if (handleTouched) {
      setHandleError(validateHandle(next))
    }
  }

  const handleInputBlur = () => {
    if (handleInput.trim().length > 0) {
      setHandleTouched(true)
      setHandleError(validateHandle(handleInput))
    }
  }

  const handleRefresh = () => {
    checkHealth()
    loadReport(mode)
  }

  const handleTryDemo = () => {
    setHandleError(null)
    setHandleTouched(false)
    loadReport({ kind: 'demo', scenario: 'baseline' })
  }

  const isDemo = report?.source === 'synthetic'
  const isOfflineOrStale =
    Boolean(report?.meta?.stale) ||
    Boolean(report?.meta?.offline) ||
    (mode.kind === 'profile' && Boolean(mode.offline))
  const currentHandleNorm =
    mode.kind === 'profile' ? mode.handle.trim().toLowerCase() : handleInput.trim().toLowerCase()
  const canTryOfflineCache =
    Boolean(currentHandleNorm) && rememberedHandles.includes(currentHandleNorm)
  const firstStage = report?.path[0] ?? null
  const isNewLearner =
    report !== null &&
    report.nodes.length > 0 &&
    report.nodes.every((n) => n.attempted === 0)

  const abilitySummary = useMemo(() => {
    if (!report) return null
    const active = report.nodes.filter((n) => n.attempted > 0)
    const attempted = active.reduce((s, n) => s + n.attempted, 0)
    const solved = active.reduce((s, n) => s + n.solved, 0)
    const masteries = active.map((n) => n.mastery).filter((m): m is number => m !== null)
    const avgMastery = masteries.length
      ? Math.round(masteries.reduce((a, b) => a + b, 0) / masteries.length)
      : null
    return {
      activeTopics: active.length,
      totalTopics: report.nodes.length,
      attempted,
      solved,
      solvePct: attempted > 0 ? Math.round((solved / attempted) * 100) : null,
      avgMastery,
    }
  }, [report])

  const weakestCheck = useMemo(() => {
    if (!report?.checks?.length) return null
    return report.checks.find((c) => !c.ready) ?? report.checks[0]
  }, [report])

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="top-header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <Compass size={20} />
            </div>
            <div>
              <span className="brand-name">Holocron</span>
              <span className="brand-tag">Adaptive CP Intelligence</span>
            </div>
          </div>

          <form
            className="handle-form"
            onSubmit={handleAnalyzeSubmit}
            noValidate
            aria-label="Analyze Codeforces handle"
          >
            <div className="input-group">
              <label htmlFor="cf-handle" className="visually-hidden">
                Codeforces handle
              </label>
              <input
                id="cf-handle"
                type="text"
                value={handleInput}
                onChange={handleInputChange}
                onBlur={handleInputBlur}
                placeholder="Codeforces handle (e.g. tourist)"
                autoComplete="username"
                aria-invalid={Boolean(handleError)}
                aria-describedby={handleError ? 'cf-handle-error' : undefined}
                className={`handle-input ${handleError ? 'is-invalid' : ''}`}
              />
              <button type="submit" className="btn btn-primary" disabled={loading}>
                Analyze
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleRefresh}
                disabled={loading}
                aria-label="Refresh current view"
                title="Refresh current view"
              >
                <RefreshCw size={15} className={loading ? 'spin' : ''} aria-hidden="true" />
                <span className="hide-xs">Refresh</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleTryDemo}
                disabled={loading}
                aria-label="Try synthetic demo"
                title="Try synthetic demo"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span className="hide-sm">Try demo</span>
              </button>
            </div>
            {handleError && (
              <p id="cf-handle-error" className="field-error" role="alert">
                {handleError}
              </p>
            )}
          </form>

          <div className="header-auth">
            <button
              type="button"
              className={`btn btn-sm ${guideOpen ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setGuideOpen((v) => !v)}
              aria-expanded={guideOpen}
              aria-label="Open 9-step judge walkthrough"
              title="Open 9-step judge walkthrough"
            >
              <Presentation size={14} aria-hidden="true" />
              <span className="hide-sm">Judge Guide</span>
            </button>
            <ThemeControl />
            <GoogleAuthControl user={user} onUserChange={setUser} />
          </div>
        </div>

        {/* Clean Primary Navigation Tabs */}
        <nav className="primary-nav" aria-label="Primary">
          <div className="primary-nav-inner">
            {(
              [
                ['overview', 'Overview', LayoutDashboard],
                ['graph', 'Knowledge Graph', GitBranch],
                ['roadmap', '7-Day Roadmap', Calendar],
                ['analytics', 'Analytics', BarChart3],
                ['twins', 'Twin Learners', Users],
              ] as Array<[NavTab, string, typeof LayoutDashboard]>
            ).map(([tabId, label, Icon]) => {
              const isCurrent = activeTab === tabId
              return (
                <button
                  key={tabId}
                  type="button"
                  className={`nav-tab-btn ${isCurrent ? 'is-active' : ''}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={() => switchTab(tabId)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="main-container">
        <div className="visually-hidden" aria-live="polite">
          {announcement}
        </div>

        <PresentationGuide
          open={guideOpen}
          step={guideStep}
          onClose={() => setGuideOpen(false)}
          onStepChange={(nextStep, targetTab) => {
            setGuideStep(nextStep)
            switchTab(targetTab)
          }}
        />

        {/* Demo / Replay Control Bar (strictly only shown on synthetic demo) */}
        {isDemo && report && activeTab !== 'twins' && (
          <section className="demo-banner" aria-label="Synthetic demo controls">
            <div className="demo-banner-info">
              <span className="badge badge-demo">Synthetic demo</span>
              <p>
                Showing fictional learner <code>{report.handle}</code> (not real Codeforces data).
                Replay outcomes to test adaptation:
              </p>
            </div>
            <div className="demo-actions">
              <button
                type="button"
                className={`btn btn-sm ${report.scenario === 'baseline' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => loadReport({ kind: 'demo', scenario: 'baseline' })}
                disabled={loading}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Reset
              </button>
              <button
                type="button"
                className={`btn btn-sm ${report.scenario === 'progress' ? 'btn-teal' : 'btn-secondary'}`}
                onClick={() => loadReport({ kind: 'demo', scenario: 'progress' })}
                disabled={loading}
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                Replay three solves
              </button>
              <button
                type="button"
                className={`btn btn-sm ${report.scenario === 'struggle' ? 'btn-rose' : 'btn-secondary'}`}
                onClick={() => loadReport({ kind: 'demo', scenario: 'struggle' })}
                disabled={loading}
              >
                <XCircle size={14} aria-hidden="true" />
                Replay three unsuccessful attempts
              </button>
            </div>
          </section>
        )}

        {/* Real Profile Context Pill & Health Readiness */}
        <div className="status-strip">
          {report && !isDemo && (
            <div className="profile-banner">
              <span className={`badge ${isOfflineOrStale ? 'badge-warn' : 'badge-good'}`}>
                {isOfflineOrStale ? 'Offline / cached profile' : 'Live Codeforces profile'}
              </span>
              <span>
                Viewing <strong>{report.handle}</strong> ({report.source})
              </span>
              {!isOfflineOrStale && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    loadReport({ kind: 'profile', handle: report.handle, offline: true })
                  }
                  disabled={loading}
                >
                  <WifiOff size={13} aria-hidden="true" />
                  View offline snapshot
                </button>
              )}
            </div>
          )}

          {health && (
            <div
              className="health-pill"
              title={health.message ?? 'Backend and engine readiness from /api/health'}
            >
              <Activity size={13} aria-hidden="true" />
              <span>
                {!health.reachable
                  ? 'Backend unreachable'
                  : health.backendReady === null && health.engineReady === null
                    ? 'API connected (/api/health pending)'
                    : health.backendReady && health.engineReady
                      ? 'Backend & Engine ready'
                      : `Backend: ${health.backendReady ? 'ready' : 'not ready'} · Engine: ${health.engineReady ? 'ready' : 'not ready'}`}
              </span>
            </div>
          )}
        </div>

        {/* Offline / Stale Status Banner using meta.stale and meta.asOf */}
        {report && isOfflineOrStale && (
          <section className="offline-banner" role="status" aria-label="Offline status">
            <div className="offline-banner-main">
              <WifiOff size={18} aria-hidden="true" className="offline-icon" />
              <div>
                <strong>
                  {report.meta?.stale
                    ? 'Showing stale cached analysis'
                    : 'Offline snapshot mode'}
                </strong>
                <div className="offline-meta-line">
                  <Clock size={13} aria-hidden="true" />
                  <span>
                    As of: <code>{formatAsOf(report.meta?.asOf)}</code>
                  </span>
                  {report.meta?.reason && <span>· {report.meta.reason}</span>}
                </div>
              </div>
            </div>
            {mode.kind === 'profile' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  loadReport({ kind: 'profile', handle: mode.handle, offline: false })
                }
                disabled={loading}
              >
                <RefreshCw size={13} aria-hidden="true" />
                Retry live fetch
              </button>
            )}
          </section>
        )}

        {/* API Error / 501 / Offline Alert (hidden on Twin Learners tab which manages its own state) */}
        {apiError && activeTab !== 'twins' && (
          <section
            className={`alert-card ${apiError.kind === 'not_implemented' ? 'alert-info' : 'alert-warn'}`}
            role="alert"
          >
            <AlertTriangle size={20} aria-hidden="true" className="alert-icon" />
            <div className="alert-body">
              <h2>
                {apiError.kind === 'not_implemented'
                  ? 'Live Codeforces import is pending'
                  : apiError.kind === 'offline'
                    ? 'API server is unreachable'
                    : apiError.kind === 'invalid_input'
                      ? 'Could not load that handle'
                      : 'Something went wrong'}
              </h2>
              <p>{apiError.message}</p>
            </div>
            <div className="alert-actions">
              {canTryOfflineCache && mode.kind === 'profile' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    loadReport({ kind: 'profile', handle: mode.handle, offline: true })
                  }
                >
                  <WifiOff size={14} aria-hidden="true" />
                  Load cached snapshot (offline=1)
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={handleTryDemo}>
                <Play size={14} aria-hidden="true" />
                Try synthetic demo
              </button>
            </div>
          </section>
        )}

        {/* New Learner Notice */}
        {isNewLearner && (
          <section className="alert-card alert-info" aria-label="New learner notice">
            <Compass size={20} aria-hidden="true" className="alert-icon" />
            <div className="alert-body">
              <h2>New learner — no practice history yet</h2>
              <p>
                Start with Stage 1 below to establish a baseline before progress comparisons appear.
              </p>
            </div>
          </section>
        )}

        {/* Loading Skeleton */}
        {loading && !report && (
          <div className="loading-state" aria-busy="true">
            <div className="skeleton-card" />
            <div className="skeleton-grid">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          </div>
        )}

        {/* TAB 1: OVERVIEW (Answers the 5 Judge Questions in <30s) */}
        {activeTab === 'overview' && report && (
          <>
            {/* 5-Question Summary Strip */}
            <section className="ability-strip" aria-label="Learner summary">
              <div className="card ability-tile">
                <span className="kpi-label">1. Current Ability</span>
                <strong className="kpi-value">
                  {abilitySummary?.avgMastery !== null && abilitySummary?.avgMastery !== undefined
                    ? `${abilitySummary.avgMastery}% avg mastery`
                    : 'No rated history'}
                </strong>
                <span className="kpi-sub">
                  {abilitySummary?.solved ?? 0}/{abilitySummary?.attempted ?? 0} solved across{' '}
                  {abilitySummary?.activeTopics ?? 0}/{abilitySummary?.totalTopics ?? 0} topics
                </span>
              </div>

              <div className="card ability-tile">
                <span className="kpi-label">2. What&apos;s Holding You Back</span>
                <strong className="kpi-value ability-topic">
                  {weakestCheck
                    ? `${weakestCheck.topic} (${weakestCheck.rating ?? '—'})`
                    : report.target?.topic ?? firstStage?.topic ?? 'Placement needed'}
                </strong>
                <span className="kpi-sub">
                  {report.target
                    ? `Target goal: ${report.target.topic} at ${report.target.rating ?? '—'}`
                    : 'Based on prerequisite diagnostic'}
                </span>
              </div>

              <div className="card ability-tile">
                <span className="kpi-label">5. How You&apos;re Improving</span>
                <strong className="kpi-value">
                  {report.comparison?.deltaPp !== null && report.comparison?.deltaPp !== undefined
                    ? `${report.comparison.deltaPp > 0 ? '+' : ''}${report.comparison.deltaPp} pp`
                    : 'Pending follow-up'}
                </strong>
                <span className="kpi-sub">
                  {report.comparison
                    ? `${report.comparison.topic} ${report.comparison.rating ?? ''}: ${report.comparison.before.solved}/${report.comparison.before.attempted} → ${report.comparison.after.solved}/${report.comparison.after.attempted}`
                    : 'Matched checkpoint'}
                </span>
              </div>
            </section>

            {/* 3. Why + 4. What should I practise next? */}
            <section className="hero-grid" aria-labelledby="next-practice-heading">
              <article className="card hero-action-card">
                <div className="eyebrow">4. What should I practise next?</div>
                {firstStage ? (
                  <>
                    <h1 id="next-practice-heading" className="hero-title">
                      Practice <span className="highlight-topic">{firstStage.topic}</span>
                      {firstStage.rating !== null && (
                        <span className="hero-rating">at rating {firstStage.rating}</span>
                      )}
                    </h1>
                    <p className="hero-reason">{firstStage.reason}</p>

                    {firstStage.problems.length > 0 ? (
                      <div className="hero-problems">
                        <span className="hero-problems-label">Recommended first tasks:</span>
                        <div className="hero-problem-pills">
                          {firstStage.problems.map((p) =>
                            p.url ? (
                              <a
                                key={p.id}
                                href={p.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="problem-pill is-link"
                              >
                                <BookOpen size={14} aria-hidden="true" />
                                {p.title}
                                <ExternalLink size={12} aria-hidden="true" />
                              </a>
                            ) : (
                              <span
                                key={p.id}
                                className="problem-pill is-static"
                                title="Synthetic demo problem (no external link)"
                              >
                                <Lock size={13} aria-hidden="true" />
                                {p.title}
                              </span>
                            ),
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="missing-problems">
                        No unseen catalog tasks matched this stage yet.
                      </p>
                    )}

                    <div className="hero-quick-links">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => switchTab('graph')}
                      >
                        <GitBranch size={14} aria-hidden="true" />
                        Inspect Knowledge Graph
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => switchTab('roadmap')}
                      >
                        <Calendar size={14} aria-hidden="true" />
                        Open 7-Day Roadmap
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h1 id="next-practice-heading" className="hero-title">
                      No next practice stage available yet
                    </h1>
                    <p className="hero-reason">
                      Once enough practice history or catalog problems are available, your next step will appear here.
                    </p>
                  </>
                )}
              </article>

              <article className="card hero-diagnosis-card" aria-labelledby="diagnosis-heading">
                <div className="eyebrow">3. Why does the system think that?</div>
                <h2 id="diagnosis-heading" className="diagnosis-title">
                  {report.diagnosis}
                </h2>
                {report.evidence.length > 0 ? (
                  <ul className="evidence-list">
                    {report.evidence.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-copy">No supporting evidence lines were provided.</p>
                )}
                {report.target && (
                  <div className="target-chip-row">
                    <span className="roadmap-meta-pill">
                      <Target size={12} aria-hidden="true" />
                      Target: {report.target.topic} · {report.target.rating ?? '—'} ({report.target.mode})
                    </span>
                  </div>
                )}
              </article>
            </section>

            <div className="workspace-grid">
              <div className="workspace-col">
                <ComparisonCard comparison={report.comparison} isDemo={isDemo} />
              </div>
              <div className="workspace-col">
                <LearningPath stages={report.path} />
              </div>
            </div>
          </>
        )}

        {/* TAB 2: KNOWLEDGE GRAPH */}
        {activeTab === 'graph' && report && (
          <ConceptGraph
            nodes={report.nodes}
            edges={report.edges}
            edgeReasons={report.edgeReasons}
            path={report.path}
            target={report.target}
            selectedTopic={selectedTopic}
            onSelectTopic={setSelectedTopic}
          />
        )}

        {/* TAB 3: 7-DAY ROADMAP */}
        {activeTab === 'roadmap' && report && <WeeklyRoadmap report={report} />}

        {/* TAB 4: ANALYTICS */}
        {activeTab === 'analytics' && report && <AnalyticsView report={report} />}

        {/* TAB 5: TWIN LEARNERS */}
        {activeTab === 'twins' && <TwinLearnersView />}
      </main>

      <footer className="app-footer">
        <p>
          Holocron Adaptive CP Trainer · No live contest hints, solutions, or code are provided.
        </p>
      </footer>
    </div>
  )
}
