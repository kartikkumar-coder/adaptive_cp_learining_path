import { useEffect, useMemo, useState } from 'react'
import { CheckSquare, Square, Clock, Award, BookOpen, ExternalLink, Lock, Target } from 'lucide-react'
import type { AnalysisReport, CatalogProblem } from '../types/report'

interface WeeklyRoadmapProps {
  report: AnalysisReport
}

type DailyMinutes = 30 | 60 | 90 | 120

const TIME_PREF_KEY = 'holocron.roadmap.minutes.v1'

function loadTimePref(): DailyMinutes {
  try {
    const val = Number(localStorage.getItem(TIME_PREF_KEY))
    if (val === 30 || val === 60 || val === 90 || val === 120) return val
  } catch {
    // Ignore
  }
  return 60
}

function loadDoneMap(handle: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(`holocron.roadmap.done.v1.${handle}`)
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

interface DayPlan {
  day: number
  label: string
  objective: string
  topic: string
  rating: number | null
  reason: string
  requirement: string
  promotionCriteria: string
  isCheckpoint: boolean
  problems: CatalogProblem[]
}

export function WeeklyRoadmap({ report }: WeeklyRoadmapProps) {
  const [dailyMinutes, setDailyMinutes] = useState<DailyMinutes>(loadTimePref)
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(() => loadDoneMap(report.handle))

  useEffect(() => {
    setDoneMap(loadDoneMap(report.handle))
  }, [report.handle])

  const handleTimeChange = (mins: DailyMinutes) => {
    setDailyMinutes(mins)
    try {
      localStorage.setItem(TIME_PREF_KEY, String(mins))
    } catch {
      // Ignore
    }
  }

  const toggleDayDone = (dayKey: string) => {
    setDoneMap((prev) => {
      const next = { ...prev, [dayKey]: !prev[dayKey] }
      try {
        localStorage.setItem(`holocron.roadmap.done.v1.${report.handle}`, JSON.stringify(next))
      } catch {
        // Ignore
      }
      return next
    })
  }

  const days = useMemo<DayPlan[]>(() => {
    const s1 = report.path[0]
    const s2 = report.path[1] ?? s1
    const s3 = report.path[2] ?? s2
    if (!s1) return []

    const maxPerDay = dailyMinutes <= 30 ? 1 : dailyMinutes <= 60 ? 2 : 3
    const prereqOf = (topic: string) => {
      const deps = report.edges.filter(([, to]) => to === topic).map(([from]) => from)
      return deps.length > 0 ? `Requires: ${deps.join(', ')}` : 'Foundational topic'
    }

    return [
      {
        day: 1,
        label: 'Day 1 · Foundation Start',
        objective: `Build consistency on ${s1.topic}`,
        topic: s1.topic,
        rating: s1.rating,
        reason: s1.reason,
        requirement: prereqOf(s1.topic),
        promotionCriteria: 'Solve at least 1 unseen task independently without editorial hints.',
        isCheckpoint: false,
        problems: s1.problems.slice(0, maxPerDay),
      },
      {
        day: 2,
        label: 'Day 2 · Foundation Consolidation',
        objective: `Complete Stage 1 checkpoint on ${s1.topic}`,
        topic: s1.topic,
        rating: s1.rating,
        reason: s1.reason,
        requirement: prereqOf(s1.topic),
        promotionCriteria: 'Reach >= 2/3 solves across Days 1–2 to unlock Stage 2.',
        isCheckpoint: false,
        problems: s1.problems.slice(1, 1 + maxPerDay).length ? s1.problems.slice(1, 1 + maxPerDay) : s1.problems.slice(0, 1),
      },
      {
        day: 3,
        label: 'Day 3 · Bridge Practice',
        objective: `Connect foundation to ${s2.topic}`,
        topic: s2.topic,
        rating: s2.rating,
        reason: s2.reason,
        requirement: prereqOf(s2.topic),
        promotionCriteria: 'Track first-attempt accuracy and retry span.',
        isCheckpoint: false,
        problems: s2.problems.slice(0, maxPerDay),
      },
      {
        day: 4,
        label: 'Day 4 · Bridge Reinforcement',
        objective: `Deepen ${s2.topic} execution`,
        topic: s2.topic,
        rating: s2.rating,
        reason: s2.reason,
        requirement: prereqOf(s2.topic),
        promotionCriteria: 'Keep retries <= 1 per solved problem.',
        isCheckpoint: false,
        problems: s2.problems.slice(1, 1 + maxPerDay).length ? s2.problems.slice(1, 1 + maxPerDay) : s2.problems.slice(0, 1),
      },
      {
        day: 5,
        label: 'Day 5 · Revision Checkpoint',
        objective: 'Review unresolved attempts & verify readiness',
        topic: report.comparison?.topic ?? s1.topic,
        rating: report.comparison?.rating ?? s1.rating,
        reason: 'Matched checkpoint before advancing to full target difficulty.',
        requirement: 'Re-attempt any unresolved tasks from Days 1–4',
        promotionCriteria: '2+ of 3 checkpoint solves advances; 0 solves steps down difficulty.',
        isCheckpoint: true,
        problems: s1.problems.slice(0, 1),
      },
      {
        day: 6,
        label: 'Day 6 · Target Transfer',
        objective: `Apply skills to ${s3.topic}`,
        topic: s3.topic,
        rating: s3.rating,
        reason: s3.reason,
        requirement: prereqOf(s3.topic),
        promotionCriteria: 'Solve at target rating without falling back to easier tags.',
        isCheckpoint: false,
        problems: s3.problems.slice(0, maxPerDay),
      },
      {
        day: 7,
        label: 'Day 7 · Weekly Assessment',
        objective: `Verify transfer on ${report.target?.topic ?? s3.topic}`,
        topic: report.target?.topic ?? s3.topic,
        rating: report.target?.rating ?? s3.rating,
        reason: 'Refresh your Holocron profile after Day 7 to measure matched deltaPp.',
        requirement: prereqOf(report.target?.topic ?? s3.topic),
        promotionCriteria: 'Click Refresh in Holocron to update mastery and matched comparison.',
        isCheckpoint: true,
        problems: s3.problems.slice(1, 1 + maxPerDay).length ? s3.problems.slice(1, 1 + maxPerDay) : s3.problems.slice(0, 1),
      },
    ]
  }, [report, dailyMinutes])

  const completedCount = days.filter((d) => doneMap[`day-${d.day}`]).length

  return (
    <section className="roadmap-view" aria-labelledby="roadmap-heading">
      <div className="card roadmap-header-card">
        <div className="card-header">
          <div>
            <h2 id="roadmap-heading">7-Day Personalised Weekly Roadmap</h2>
            <p className="card-subtitle">
              Derived directly from your 3-stage adaptive plan and prerequisite checks ({completedCount}/7 days checked).
            </p>
          </div>

          <div className="time-pref-group" role="group" aria-label="Daily time preference">
            <Clock size={14} aria-hidden="true" />
            <span className="time-pref-label">Daily time:</span>
            {([30, 60, 90, 120] as DailyMinutes[]).map((mins) => (
              <button
                key={mins}
                type="button"
                className={`filter-chip ${dailyMinutes === mins ? 'is-active' : ''}`}
                onClick={() => handleTimeChange(mins)}
                aria-pressed={dailyMinutes === mins}
              >
                {mins}m
              </button>
            ))}
          </div>
        </div>

        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill bar-good"
            style={{ width: `${days.length ? Math.round((completedCount / days.length) * 100) : 0}%` }}
          />
        </div>
      </div>

      {days.length === 0 ? (
        <div className="card">
          <p className="empty-copy">
            No stages are available to build a 7-day roadmap yet. Analyze a handle or load the synthetic demo.
          </p>
        </div>
      ) : (
        <ol className="roadmap-grid">
          {days.map((d) => {
            const isDone = Boolean(doneMap[`day-${d.day}`])
            return (
              <li
                key={d.day}
                className={`card roadmap-day-card ${d.isCheckpoint ? 'is-checkpoint' : ''} ${isDone ? 'is-done' : ''}`}
              >
                <div className="roadmap-day-top">
                  <button
                    type="button"
                    className="day-check-btn"
                    onClick={() => toggleDayDone(`day-${d.day}`)}
                    aria-pressed={isDone}
                    aria-label={`Mark ${d.label} as ${isDone ? 'incomplete' : 'complete'}`}
                  >
                    {isDone ? <CheckSquare size={18} className="check-done" /> : <Square size={18} />}
                  </button>
                  <div className="roadmap-day-title-wrap">
                    <span className="roadmap-day-label">{d.label}</span>
                    <h3>{d.objective}</h3>
                  </div>
                  <span className="rating-pill">
                    {d.topic} · {d.rating !== null ? d.rating : 'Unrated'}
                  </span>
                </div>

                <p className="roadmap-reason">{d.reason}</p>

                <div className="roadmap-meta-row">
                  <span className="roadmap-meta-pill">
                    <Target size={12} aria-hidden="true" />
                    {d.requirement}
                  </span>
                  <span className="roadmap-meta-pill">
                    <Award size={12} aria-hidden="true" />
                    {d.promotionCriteria}
                  </span>
                </div>

                {d.problems.length > 0 ? (
                  <ul className="problem-list">
                    {d.problems.map((p) => (
                      <li key={`${d.day}-${p.id}`} className="problem-item">
                        {p.url ? (
                          <a href={p.url} target="_blank" rel="noopener noreferrer" className="problem-link">
                            <BookOpen size={14} aria-hidden="true" />
                            <span className="problem-title">{p.title}</span>
                            <span className="problem-id">{p.id}</span>
                            <ExternalLink size={13} aria-hidden="true" />
                          </a>
                        ) : (
                          <div className="problem-static">
                            <Lock size={14} aria-hidden="true" />
                            <span className="problem-title">{p.title}</span>
                            <span className="problem-id">Demo task · no link</span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="missing-problems">No unseen catalog tasks assigned for this slot.</p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
