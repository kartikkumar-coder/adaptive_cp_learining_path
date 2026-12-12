import { useCallback, useEffect, useRef, useState } from 'react'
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
} from 'lucide-react'
import { ApiError, fetchDemoReport, fetchProfileReport } from './services/api'
import { restoreSession } from './services/googleAuth'
import type { AnalysisReport, DemoScenario, GoogleUser } from './types/report'
import { GoogleAuthControl } from './components/GoogleAuthControl'
import { ConceptGraph } from './components/ConceptGraph'
import { LearningPath } from './components/LearningPath'
import { ComparisonCard } from './components/ComparisonCard'

const HANDLE_REGEX = /^[A-Za-z0-9_.-]{3,24}$/

type ActiveSourceMode =
  | { kind: 'demo'; scenario: DemoScenario }
  | { kind: 'profile'; handle: string }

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
  const [handleInput, setHandleInput] = useState('')
  const [handleTouched, setHandleTouched] = useState(false)
  const [handleError, setHandleError] = useState<string | null>(null)

  const [mode, setMode] = useState<ActiveSourceMode>({ kind: 'demo', scenario: 'baseline' })
  const [report, setReport] = useState<AnalysisReport | null>(null)
  const [selectedTopic, setSelectedTopic] = useState<string>('')
  const [loading, setLoading] = useState<boolean>(true)
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [announcement, setAnnouncement] = useState<string>('')

  const abortRef = useRef<AbortController | null>(null)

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
          : await fetchProfileReport(target.handle, controller.signal)

      setReport(data)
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
      } else {
        setAnnouncement(`Loaded adaptive learning path for ${data.handle}.`)
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (err instanceof ApiError) {
        setApiError(err)
        // Never silently replace a live profile request with synthetic demo data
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
    loadReport({ kind: 'demo', scenario: 'baseline' })
    return () => abortRef.current?.abort()
  }, [loadReport])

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
    loadReport(mode)
  }

  const handleTryDemo = () => {
    setHandleError(null)
    setHandleTouched(false)
    loadReport({ kind: 'demo', scenario: 'baseline' })
  }

  const isDemo = report?.source === 'synthetic'
  const firstStage = report?.path[0] ?? null
  const isNewLearner =
    report !== null &&
    report.nodes.length > 0 &&
    report.nodes.every((n) => n.attempted === 0)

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
              <span className="brand-tag">Adaptive CP Coach</span>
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
              >
                <Sparkles size={15} aria-hidden="true" />
                Try demo
              </button>
            </div>
            {handleError && (
              <p id="cf-handle-error" className="field-error" role="alert">
                {handleError}
              </p>
            )}
          </form>

          <div className="header-auth">
            <GoogleAuthControl user={user} onUserChange={setUser} />
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="main-container">
        <div className="visually-hidden" aria-live="polite">
          {announcement}
        </div>

        {/* Demo / Replay Control Bar (strictly only shown on synthetic demo) */}
        {isDemo && report && (
          <section className="demo-banner" aria-label="Synthetic demo controls">
            <div className="demo-banner-info">
              <span className="badge badge-demo">Synthetic demo</span>
              <p>
                Showing fictional learner <code>{report.handle}</code> (not real Codeforces data).
                Replay outcomes to see how the recommendation adapts:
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

        {/* Real Profile Context Pill */}
        {report && !isDemo && (
          <div className="profile-banner">
            <span className="badge badge-good">Live Codeforces profile</span>
            <span>
              Viewing <strong>{report.handle}</strong> ({report.source})
            </span>
          </div>
        )}

        {/* API Error / 501 / Offline Alert */}
        {apiError && (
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
            <button type="button" className="btn btn-primary btn-sm" onClick={handleTryDemo}>
              <Play size={14} aria-hidden="true" />
              Try synthetic demo
            </button>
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

        {/* Core Report View */}
        {report && (
          <>
            {/* First screen: "What should I practice next, and why?" */}
            <section className="hero-grid" aria-labelledby="next-practice-heading">
              <article className="card hero-action-card">
                <div className="eyebrow">What should I practice next?</div>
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
                <div className="eyebrow">Why this recommendation?</div>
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
              </article>
            </section>

            {/* Main 2-column workspace */}
            <div className="workspace-grid">
              <div className="workspace-col">
                <ConceptGraph
                  nodes={report.nodes}
                  edges={report.edges}
                  selectedTopic={selectedTopic}
                  onSelectTopic={setSelectedTopic}
                />
                <ComparisonCard comparison={report.comparison} isDemo={isDemo} />
              </div>

              <div className="workspace-col">
                <LearningPath stages={report.path} />
              </div>
            </div>
          </>
        )}
      </main>

      <footer className="app-footer">
        <p>
          Holocron Adaptive CP Trainer · No live contest hints, solutions, or code are provided.
        </p>
      </footer>
    </div>
  )
}
