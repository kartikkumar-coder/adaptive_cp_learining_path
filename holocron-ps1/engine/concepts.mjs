// A small teaching graph. Edges are hypotheses about useful preparation.
const curriculum = [
  ['graphs', 'shortest paths', 'Represent vertices and edges before reasoning about path costs.'],
  ['graphs', 'dfs and similar', 'A traversal needs a way to enumerate neighbours.'],
  ['graphs', 'trees', 'Connectivity and cycles distinguish trees from general graphs.'],
  ['graphs', 'flows', 'Flow networks use directed edges and paths.'],
  ['math', 'number theory', 'Integer arithmetic underlies divisibility and remainders.'],
  ['math', 'combinatorics', 'Counting arguments use sums and products.'],
  [
    'combinatorics',
    'probabilities',
    'Counting favourable and possible outcomes helps with discrete probability.',
  ],
  ['math', 'geometry', 'Coordinates and distances rely on arithmetic and algebra.'],
  ['data structures', 'dsu', 'Disjoint sets use stored representatives and parent links.'],
]

export const relationships = Object.freeze(
  curriculum.map(([from, to, reason]) => Object.freeze({ from, to, reason })),
)
export const topics = Object.freeze([
  ...new Set(['implementation', ...curriculum.flatMap(([a, b]) => [a, b])]),
])

export function chainFor(topic, links = relationships) {
  const seen = new Set()
  const chain = []
  while (topic) {
    if (seen.has(topic)) throw new Error('Cycle in the teaching graph')
    seen.add(topic)
    chain.unshift(topic)
    topic = links.find((edge) => edge.to === topic)?.from
  }
  return chain
}

export function independent(item, target) {
  return item.topic === target || !item.tags?.includes(target)
}
