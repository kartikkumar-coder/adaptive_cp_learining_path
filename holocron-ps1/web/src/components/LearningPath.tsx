import { ExternalLink, BookOpen, Lock } from 'lucide-react'
import type { PathStage } from '../types/report'

interface LearningPathProps {
  stages: PathStage[]
}

function getDifficultyTierClass(rating: number | null): string {
  if (rating === null) return 'tier-neutral'
  if (rating <= 1100) return 'tier-intro'
  if (rating <= 1300) return 'tier-mid'
  return 'tier-stretch'
}

export function LearningPath({ stages }: LearningPathProps) {
  if (stages.length === 0) {
    return (
      <section className="card" aria-labelledby="plan-heading">
        <div className="card-header">
          <h2 id="plan-heading">3-Stage Practice Plan</h2>
        </div>
        <p className="empty-copy">
          No practice stages are available yet. Try analyzing a handle with practice history or run the synthetic demo.
        </p>
      </section>
    )
  }

  return (
    <section className="card" aria-labelledby="plan-heading">
      <div className="card-header">
        <div>
          <h2 id="plan-heading">3-Stage Practice Plan</h2>
          <p className="card-subtitle">
            Ordered checkpoints tailored to your current evidence.
          </p>
        </div>
      </div>

      <ol className="stage-list">
        {stages.map((stage, index) => (
          <li
            key={`${stage.topic}-${stage.rating ?? 'na'}-${index}`}
            className="stage-card"
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <div className="stage-top">
              <span className="stage-number">Stage {index + 1}</span>
              <span className="stage-topic">{stage.topic}</span>
              <span className={`rating-pill ${getDifficultyTierClass(stage.rating)}`}>
                {stage.rating !== null ? `Rating ${stage.rating}` : 'Unrated'}
              </span>
            </div>
            <p className="stage-reason">{stage.reason}</p>

            {stage.problems.length > 0 ? (
              <ul className="problem-list">
                {stage.problems.map((problem) => (
                  <li key={problem.id} className="problem-item">
                    {problem.url ? (
                      <a
                        href={problem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="problem-link"
                      >
                        <BookOpen size={14} aria-hidden="true" />
                        <span className="problem-title">{problem.title}</span>
                        <span className="problem-id">{problem.id}</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    ) : (
                      <div className="problem-static" title="Demo task — no external URL">
                        <Lock size={14} aria-hidden="true" />
                        <span className="problem-title">{problem.title}</span>
                        <span className="problem-id">Demo task · no link</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="missing-problems">
                No matching unseen problems found in the catalog for this stage.
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
