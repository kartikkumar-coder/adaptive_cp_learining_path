// Fictional practice records, with no external links. These are NOT Codeforces results.
export const scenarios = ['baseline', 'progress', 'struggle']
export function demo(scenario = 'baseline') {
  if (!scenarios.includes(scenario)) throw new RangeError('Unknown scenario')
  const history = []
  function add(id, topic, rating, solved, retries, period, mode = 'practice') {
    history.push({ id, topic, rating, solved, retries, mode, period,
      retryMinutes: solved && retries > 0 ? 12 : null,
      unresolved7d: !solved })
  }
  for (let i = 0; i < 5; i++) {
    add('g' + i, 'graphs', 1200, i === 0, [1, 2, 1, 1, 0][i], 'before')
  }
  for (let i = 0; i < 4; i++) {
    add('s' + i, 'shortest paths', 1400, false, 1, 'before', 'contest')
  }
  if (scenario !== 'baseline') {
    for (let i = 0; i < 3; i++) {
      const ok = scenario === 'progress'
      add('p' + i, 'graphs', 1200, ok, ok ? (i === 1 ? 1 : 0) : 2, 'after')
    }
  }
  const catalog = []
  for (const [prefix, topic, rating] of [
    ['e', 'graphs', 1000], ['p', 'graphs', 1200],
    ['b', 'shortest paths', 1300], ['t', 'shortest paths', 1400],
    ['x', 'shortest paths', 1500]
  ]) {
    for (let i = 0; i < (prefix === 'p' ? 6 : 3); i++) {
      catalog.push({id: prefix + i, topic, rating, title: 'Demo drill ' + prefix.toUpperCase() + (i+1), url: null})
    }
  }
  return {handle: 'demo_learner', source: 'synthetic', scenario, history, catalog}
}
