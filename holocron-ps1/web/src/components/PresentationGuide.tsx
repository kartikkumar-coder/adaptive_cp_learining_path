import { ChevronLeft, ChevronRight, Presentation, X } from 'lucide-react'

export type NavTab = 'overview' | 'graph' | 'roadmap' | 'analytics' | 'twins'

interface PresentationGuideProps {
  open: boolean
  step: number
  onClose: () => void
  onStepChange: (step: number, targetTab: NavTab) => void
}

const STEPS: Array<{ title: string; detail: string; tab: NavTab }> = [
  {
    title: '1. Enter a Codeforces handle',
    detail: 'Type any handle in the top bar (or use the synthetic demo) to fetch graded submission history.',
    tab: 'overview',
  },
  {
    title: '2. Analyse historical performance',
    detail: 'Inspect current ability, overall solve rate, and recent mastery across topics.',
    tab: 'overview',
  },
  {
    title: '3. Discover hidden weaknesses',
    detail: 'Read the diagnosis and supporting evidence explaining what prerequisite is holding you back.',
    tab: 'overview',
  },
  {
    title: '4. Explore prerequisite relationships',
    detail: 'Zoom, pan, and click nodes in the Knowledge Graph to see dependency explanations.',
    tab: 'graph',
  },
  {
    title: '5. Generate a personalised roadmap',
    detail: 'Review the 7-day weekly schedule with daily time pacing and promotion criteria.',
    tab: 'roadmap',
  },
  {
    title: '6. Replay improvement',
    detail: 'On the synthetic demo, click "Replay three solves" to simulate completing Stage 1.',
    tab: 'overview',
  },
  {
    title: '7. Observe automatic adaptation',
    detail: 'Watch Stage 1 advance from graphs 1200 to shortest paths 1300 automatically.',
    tab: 'overview',
  },
  {
    title: '8. Compare two learners',
    detail: 'See two learners with identical target struggles receive different paths based on prerequisites.',
    tab: 'twins',
  },
  {
    title: '9. Review measurable outcomes',
    detail: 'Check topic mastery charts, retry load, and matched before/after percentage-point deltas.',
    tab: 'analytics',
  },
]

export function PresentationGuide({
  open,
  step,
  onClose,
  onStepChange,
}: PresentationGuideProps) {
  if (!open) return null

  const current = STEPS[step] ?? STEPS[0]

  return (
    <aside className="presentation-bar" aria-label="Hackathon presentation walkthrough">
      <div className="presentation-main">
        <span className="badge badge-demo">
          <Presentation size={13} aria-hidden="true" />
          Judge Guide ({step + 1}/{STEPS.length})
        </span>
        <div className="presentation-text">
          <strong>{current.title}</strong>
          <span>{current.detail}</span>
        </div>
      </div>

      <div className="presentation-actions">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={step === 0}
          onClick={() => {
            const prev = Math.max(0, step - 1)
            onStepChange(prev, STEPS[prev].tab)
          }}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          Prev
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={step === STEPS.length - 1}
          onClick={() => {
            const next = Math.min(STEPS.length - 1, step + 1)
            onStepChange(next, STEPS[next].tab)
          }}
        >
          Next
          <ChevronRight size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn-icon"
          onClick={onClose}
          aria-label="Close judge walkthrough"
          title="Close walkthrough"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  )
}
