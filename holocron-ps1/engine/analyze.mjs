// Minimal two-concept reference. Replace the fixed graph and bands on feat/engine.
const edges = [['graphs', 'shortest paths']]
function stats(rows) {
  const n = rows.length
  const solved = rows.filter(r => r.solved).length
  const spans = rows.map(r => r.retryMinutes).filter(Number.isFinite)
  return {
    attempted: n, solved,
    successPct: n ? Math.round(100 * solved / n) : null,
    retries: rows.reduce((s,r) => s + r.retries, 0),
    unresolved7d: rows.filter(r => r.unresolved7d).length,
    meanRetryMinutes: spans.length ? Math.round(spans.reduce((a,b) => a + b, 0) / spans.length) : null
  }
}

export function analyze({handle, source, scenario, history, catalog}) {
  const [base, goal] = edges[0]
  const byTopic = topic => history.filter(r => r.topic === topic)
  const nodes = [base, goal].map(topic => {
    const rows = byTopic(topic)
    const recent = rows.slice(-5)
    const wins = recent.filter(r => r.solved).length
    return {topic, ...stats(rows), mastery: recent.length ? Math.round(100 * (wins + 1) / (recent.length + 2)) : null}
  })
  const matched = byTopic(base).filter(r => r.rating === 1200 && r.mode === 'practice')
  const before = stats(matched.filter(r => r.period === 'before'))
  const after = stats(matched.filter(r => r.period === 'after'))
  const pass = after.attempted >= 3 && after.successPct >= 66
  const down = after.attempted >= 3 && after.successPct < 34
  const observed = new Set(history.map(r => r.id))
  const route = pass
    ? [[goal,1300,'Try an introductory shortest-path problem after the graph checkpoint.'],
       [goal,1400,'Revisit the original difficulty.'], [goal,1500,'Stretch only after independent solves.']]
    : down
    ? [[base,1000,'Lower the difficulty after repeated unsuccessful attempts.'],
       [base,1200,'Repeat the graph checkpoint.'], [goal,1300,'Apply the skill to shortest paths.']]
    : [[base,1200,'Check basic graph skills on three fresh problems.'],
       [goal,1300,'Connect graph traversal to shortest paths.'], [goal,1400,'Reassess the original difficulty.']]
  const path = route.map(([topic, rating, reason]) => ({
    topic, rating, reason,
    problems: catalog.filter(p => p.topic === topic && p.rating === rating && !observed.has(p.id)).slice(0,3)
  }))
  const diagnosis = pass
    ? 'Graph practice improved. Check whether that transfers to shortest paths.'
    : down ? 'The graph checkpoint was difficult. Try simpler graph problems first.'
    : 'Basic graph skills may be limiting shortest-path performance. Check this on separate graph problems.'
  const evidence = [
    'Graph practice at 1200 before the plan: ' + before.solved + '/' + before.attempted + ' solved.',
    'Shortest paths: ' + nodes[1].solved + '/' + nodes[1].attempted + ' solved.',
    ...(after.attempted ? ['New graph practice at 1200: ' + after.solved + '/' + after.attempted + ' solved.'] : [])
  ]
  return {handle, source, scenario, nodes, edges, diagnosis, evidence, path,
    comparison: {topic: base, rating: 1200, mode: 'practice', before, after,
      deltaPp: before.successPct == null || after.successPct == null ? null : after.successPct - before.successPct}}
}
