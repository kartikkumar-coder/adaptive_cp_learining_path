import { twins } from './twins.mjs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import * as engine from '../engine/analyze.mjs'
import { demo, scenarios } from '../shared/demo.mjs'
import { ApiError } from './codeforces.mjs'
import { createProfiles } from './profiles.mjs'

export function createApi(options = {}) {
  // The starter is a two-topic synthetic exercise. Only an opted-in engine sees learner records.
  const profile = createProfiles({
    analyzeLive: engine.supportsLiveProfiles === true ? engine.analyze : undefined,
    ...options,
  })
  return createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(body, null, 2))
    }
    try {
      if (req.method !== 'GET') return send(405, { error: 'GET only' })
      const { pathname, searchParams } = new URL(req.url, 'http://localhost')
      if (pathname === '/api/health') {
        return send(200, {
          status: 'ok',
          liveEngine: engine.supportsLiveProfiles === true,
          scenarios,
        })
      }
      const budgets = searchParams.getAll('minutes')
      const minutes = Number(budgets[0] ?? 60)
      if (budgets.length > 1 || !/^\d+$/.test(budgets[0] ?? '60') || minutes < 15 || minutes > 240)
        throw new ApiError(400, 'Use one minutes value from 15 to 240.')
      if (pathname === '/api/twins') return send(200, twins(minutes))
      if (pathname === '/api/profile') {
        const handles = searchParams.getAll('handle')
        if (handles.length !== 1) return send(400, { error: 'Provide exactly one handle.' })
        const offline = searchParams.getAll('offline')
        if (offline.length > 1 || (offline.length && !['0', '1'].includes(offline[0]))) {
          return send(400, { error: 'Use offline=1 for a saved profile or offline=0 to refresh.' })
        }
        const result = await profile(handles[0], { offline: offline[0] === '1', minutes })
        res.setHeader('X-Profile-Source', result.meta.stale ? 'cached' : 'live')
        return send(200, result)
      }
      if (pathname === '/' || pathname === '/api/demo') {
        const scenario = searchParams.get('scenario') || 'baseline'
        if (!scenarios.includes(scenario)) return send(400, { error: 'Unknown demo scenario' })
        return send(200, engine.analyze({ ...demo(scenario), context: { minutes } }))
      }
      return send(404, { error: 'Unknown route' })
    } catch (e) {
      if (e instanceof ApiError) return send(e.status, { error: e.message })
      if (e.code === 'ERR_INVALID_URL') return send(400, { error: 'Invalid URL.' })
      return send(500, { error: 'Unable to build a profile. Check the engine and local storage.' })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApi().listen(8787, '127.0.0.1', () =>
    console.log('Demo JSON at http://127.0.0.1:8787/api/demo'),
  )
}
