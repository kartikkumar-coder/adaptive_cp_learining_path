import {createServer} from 'node:http'
import {pathToFileURL} from 'node:url'
import {analyze} from '../engine/analyze.mjs'
import {demo, scenarios} from '../shared/demo.mjs'

export function createApi() {
  return createServer((req, res) => {
    const send = (code, body) => {
      res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
      res.end(JSON.stringify(body, null, 2))
    }
    const {pathname, searchParams} = new URL(req.url, 'http://localhost')
    if (req.method !== 'GET') return send(405,{error:'GET only'})
    if (pathname === '/api/profile') return send(501,{error:'Live import is pending. Choose the labeled demo.'})
    if (pathname === '/' || pathname === '/api/demo') {
      const scenario = searchParams.get('scenario') || 'baseline'
      if (!scenarios.includes(scenario)) return send(400,{error:'Unknown demo scenario'})
      return send(200, analyze(demo(scenario)))
    }
    return send(404,{error:'Unknown route'})
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApi().listen(8787, '127.0.0.1', () => console.log('Demo JSON at http://127.0.0.1:8787/api/demo'))
}
