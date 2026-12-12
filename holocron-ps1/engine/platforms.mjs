// All inputs here are normalized snapshots. Networking belongs to the API.
export const supportedPlatforms = Object.freeze(['codeforces', 'leetcode', 'atcoder', 'codechef'])

const labels = ['Easy', 'Medium', 'Hard']
const aliases = new Map([
  ['graph', 'graphs'],
  ['shortest path', 'shortest paths'],
  ['dynamic programming', 'dp'],
  ['depth first search', 'dfs and similar'],
  ['union find', 'dsu'],
  ['tree', 'trees'],
  ['sorting', 'sortings'],
  ['string', 'strings'],
  ['mathematics', 'math'],
])

function topic(value) {
  if (typeof value !== 'string' || !value.trim()) return 'unclassified'
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[-_ ]+/g, ' ')
  return aliases.get(key) ?? key
}

export const codeforcesScale = {
  start: 800,
  preferred: 1000,
  ceiling: 1200,
  shift: (rating, steps) => Math.max(800, Math.min(3500, Math.round(rating / 100 + steps) * 100)),
  display: (value) => value,
}

function scaleFor(platform) {
  if (platform === 'leetcode')
    return {
      start: 1,
      preferred: 1,
      ceiling: 1,
      shift: (value, steps) => Math.max(1, Math.min(3, value + Math.sign(steps))),
      display: (value) => labels[value - 1] ?? null,
    }
  if (platform === 'codeforces') return codeforcesScale
  const start = platform === 'atcoder' ? 100 : 500
  return {
    start,
    preferred: start + 200,
    ceiling: start + 400,
    shift: (value, steps) => Math.max(100, value + steps * 100),
    display: (value) => value,
  }
}

function level(platform, row) {
  if (platform === 'leetcode') {
    const name = String(row.difficulty ?? row.rating ?? '')
      .trim()
      .toLowerCase()
    return labels.findIndex((label) => label.toLowerCase() === name) + 1 || null
  }
  if (!Number.isFinite(row.rating)) return null
  if (platform === 'codeforces') return row.rating > 0 ? row.rating : null
  return Math.max(100, Math.round(row.rating / 100) * 100)
}

function normalize(platform, row) {
  if (row.platform != null && row.platform !== platform)
    throw new TypeError('Problem platform must match its profile')
  if (!['number', 'string'].includes(typeof row.id) || !String(row.id).trim())
    throw new TypeError('A platform-local problem ID is required')
  const id = String(row.id).trim()
  const tags = (row.tags ?? []).map(topic)
  const primary = topic(row.topic ?? tags[0])
  return {
    ...row,
    id,
    platform,
    key: platform + ':' + id,
    tags,
    topic: primary === 'graphs' && tags.includes('shortest paths') ? 'shortest paths' : primary,
    nativeRating: row.rating ?? null,
    rating: level(platform, row),
  }
}

// Never expose internal ordinal numbers as LeetCode ratings.
function showLevels(report, scale) {
  for (const item of [
    report.target,
    report.comparison,
    report.transfer,
    ...report.checks,
    ...report.nodes.flatMap((n) => n.bands),
    ...report.path,
    ...report.path.flatMap((s) => s.problems),
  ]) {
    item.rating = scale.display(item.rating)
  }
  return report
}

export function selectedReports({ platforms, profiles = {} }, analyzeOne) {
  if (!Array.isArray(platforms) || !platforms.length)
    throw new TypeError('Select at least one platform')
  const selected = [...new Set(platforms)]
  const reports = {},
    missingPlatforms = [],
    queue = [],
    totals = new Map()
  for (const platform of selected) {
    if (!supportedPlatforms.includes(platform))
      throw new TypeError('Unsupported platform: ' + platform)
    const snapshot = profiles[platform]
    if (!snapshot) {
      missingPlatforms.push(platform)
      continue
    }
    const scale = scaleFor(platform)
    const history = (snapshot.history ?? []).map((r) => normalize(platform, r))
    const seen = new Set(history.map((r) => r.id))
    const catalog = (snapshot.catalog ?? [])
      .map((r) => normalize(platform, r))
      .filter((p) => !seen.has(p.id) && p.topic !== 'unclassified')
    const report = analyzeOne(
      {
        handle: snapshot.handle,
        source: platform,
        scenario: snapshot.scenario ?? 'snapshot',
        history,
        catalog,
      },
      scale,
    )
    reports[platform] = showLevels(report, scale)
    for (const node of report.nodes) {
      if (!node.attempted) continue
      const entry = totals.get(node.topic) ?? {
        topic: node.topic,
        attempted: 0,
        solved: 0,
        platforms: [],
      }
      entry.attempted += node.attempted
      entry.solved += node.solved
      entry.platforms.push(platform)
      totals.set(node.topic, entry)
    }
  }
  // Interleave only the first stage. Do not skip a missing prerequisite.
  for (let i = 0; i < 3; i++) {
    for (const platform of selected) {
      const problem = reports[platform]?.path[0].problems[i]
      if (problem) queue.push(problem)
    }
  }
  return { platforms: selected, missingPlatforms, reports, queue, topics: [...totals.values()] }
}
