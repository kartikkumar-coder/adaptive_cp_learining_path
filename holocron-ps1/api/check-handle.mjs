import { createClient } from './codeforces.mjs'
import { normalize } from './normalize.mjs'

try {
  const data = await createClient().load(process.argv[2])
  const { history, catalog } = normalize(data, Math.floor(Date.now() / 1000))
  console.log(JSON.stringify({
    source: 'codeforces', truncated: data.truncated, submissions: data.submissions.length,
    practice: history.filter(s => s.mode === 'practice').length,
    contest: history.filter(s => s.mode === 'contest').length,
    eligibleProblems: catalog.length, latest: history.slice(-1)
  }, null, 2))
} catch (error) {
  console.error(error.status ?? 500, error.message)
  process.exitCode = 1
}
