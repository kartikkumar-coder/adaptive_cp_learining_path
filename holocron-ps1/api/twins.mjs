import { analyze } from '../engine/analyze.mjs'
import { demo } from '../shared/demo.mjs'

// Change only the independent prerequisite outcomes. Both learners use analyze().
export function twins(minutes = 60) {
  const rating = 1350
  const learners = [1, 5].map((wins, index) => {
    const input = demo()
    input.handle = 'synthetic_' + (index ? 'B' : 'A')
    input.scenario = 'twins'
    input.history
      .filter((r) => r.topic === 'graphs')
      .forEach((r, i) => {
        r.solved = i < wins
        r.unresolved7d = !r.solved
        r.retries = 0
        r.retryMinutes = null
      })
    return analyze({ ...input, context: { rating, minutes } })
  })
  const success = (topic) =>
    learners.map((r) => r.nodes.find((n) => n.topic === topic)?.successPct ?? null)
  const target = learners[0].target.topic
  const prerequisite = learners[0].checks[0]?.topic
  const nextTopics = learners.map((r) => r.path[0].topic)
  const prerequisiteSuccessPct = success(prerequisite)
  const causes = learners.map((r) => r.v3.findings[0].cause)
  return {
    synthetic: true,
    learners,
    comparison: {
      rating,
      target,
      targetSuccessPct: success(target),
      prerequisiteSuccessPct,
      causes,
      nextTopics,
      explanation: learners
        .map(
          (r, i) =>
            r.handle +
            ' solved ' +
            prerequisiteSuccessPct[i] +
            '% of independent ' +
            prerequisite +
            ' tasks. First stage: ' +
            nextTopics[i] +
            ' at ' +
            r.path[0].rating +
            '.',
        )
        .join(' '),
    },
  }
}
