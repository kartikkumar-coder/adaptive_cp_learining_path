// Retrospective coverage audit. No handles, links, submission IDs or per-user results are printed.
import { readdir, readFile } from 'node:fs/promises'
import { analyze } from './analyze.mjs'
const dir = new URL('../api/.cache/plans/', import.meta.url)
const totals = { profiles: 0, problems: 0, windows: 0, excludedProfiles: 0 }
const groups = {}
const files = await readdir(dir).catch(e => {
  if (e.code === 'ENOENT') return []
  throw e
})
for (const file of files.filter(f => f.endsWith('.json'))) {
  const plan = JSON.parse(await readFile(new URL(file, dir), 'utf8'))
  const rows = plan.baseline
  if (plan.truncated || !Array.isArray(rows) || rows.some(r =>
    !Number.isFinite(r.firstAt) || !Number.isFinite(r.lastAt) || r.lastAt < r.firstAt)) {
    totals.excludedProfiles++
    continue
  }
  rows.sort((a,b) => a.firstAt - b.firstAt)
  totals.profiles++
  totals.problems += rows.length
  // Predict every 20 distinct problems after the first 40. Score only complete, disjoint blocks.
  for (let i = 40; i + 20 <= rows.length; i += 20) {
    const time = rows[i].firstAt
    const history = rows.slice(0,i).filter(r => r.lastAt < time).map(r => ({
      ...r, period:'before', unresolved7d: !r.solved && time - r.lastAt >= 604800
    }))
    if (!history.length) continue
    const report = analyze({ history })
    const key = report.objective
    const score = groups[key] ??= { windows:0, matchedWindows:0, tasks:0, solved:0, firstTry:0 }
    totals.windows++
    score.windows++
    const step = report.path[0]
    const matched = rows.slice(i,i+20).filter(r =>
      r.mode === 'practice' && r.topic === step.topic && r.rating === step.rating &&
      (r.topic === report.target.topic || !r.tags?.includes(report.target.topic)))
    if (matched.length) score.matchedWindows++
    score.tasks += matched.length
    score.solved += matched.filter(r => r.solved).length
    score.firstTry += matched.filter(r => r.solved && r.retries === 0).length
  }
}
console.log(JSON.stringify({ ...totals, groups }, null, 2))
console.log('Matches reflect independently chosen practice. They do not establish the cause of mistakes or the effect of following a plan.')
