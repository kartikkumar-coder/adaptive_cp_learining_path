import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '../engine/analyze.mjs'
import { createApi } from './server.mjs'
import { scenarios } from '../shared/demo.mjs'

async function serve(t, options = {}) {
  const api = createApi(options)
  await new Promise((resolve,reject) => api.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(() => api.close())
  return 'http://127.0.0.1:' + api.address().port
}

async function get(base, path, status = 200) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(5000) })
  assert.equal(response.status,status,path)
  assert.match(response.headers.get('content-type') ?? '', /application\/json/, 'Check the Vite /api proxy')
  return response.json()
}

async function checkDemos(base) {
  for (const scenario of scenarios) {
    const report = await get(base, '/api/demo?scenario=' + scenario)
    assert.equal(report.source,'synthetic')
    assert.equal(report.scenario,scenario)
    assert.ok(report.path.length && report.path[0].problems.length)
    assert.ok(report.evidence.length && report.diagnosis)
    assert.ok(report.nodes.length && report.edges.length)
  }
  assert.ok((await get(base,'/api/profile?handle=',400)).error)
}

test('HTTP demo reports contain the fields used by the web app', async t => {
  const base = await serve(t)
  await checkDemos(base)
  assert.deepEqual(await get(base,'/api/health'), {
    status:'ok', liveEngine:engine.supportsLiveProfiles === true, scenarios
  })
})

const web = process.env.HOLOCRON_WEB_URL
test('running frontend serves HTML and proxies the three reports', {
  skip: web ? false : 'Set HOLOCRON_WEB_URL to the running Vite origin'
}, async () => {
  const url = new URL(web)
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname))
  const home = await fetch(url.origin,{signal:AbortSignal.timeout(5000)})
  assert.equal(home.status,200)
  assert.match(home.headers.get('content-type') ?? '', /text\/html/)
  await checkDemos(url.origin)
})

test('installed engine processes completed rounds, assigns fresh drills and remembers a refresh', {
  skip: engine.supportsLiveProfiles === true ? false : 'Waiting for Codex 2 live engine'
}, async t => {
  const planDir = await mkdtemp(join(tmpdir(),'ps1-integration-'))
  t.after(() => rm(planDir,{recursive:true,force:true}))
  let time = 1800000000
  const problems = []
  for (const topic of ['graphs','shortest paths','math','number theory','implementation','dp','greedy','binary search']) {
    for (let rating = 800; rating <= 2000; rating += 100) {
      for (let i = 0; i < 10; i++) {
        const index = 'P' + problems.length
        problems.push({contestId:1,index,name:index,tags:[topic],rating})
      }
    }
  }
  const submissions = []
  function attempt(problem, when, verdict) {
    submissions.push({problem, id:submissions.length+1, contestId:1, creationTimeSeconds:when,
      author:{participantType:'PRACTICE'}, verdict})
  }
  for (const [topic,rating] of [['graphs',1200],['shortest paths',1400]]) {
    problems.filter(p => p.tags[0] === topic && p.rating === rating).slice(0,5)
      .forEach((p,i) => attempt(p,time-900000+i,i === 0 ? 'OK' : 'WRONG_ANSWER'))
  }
  const client = { load: async () => ({ contests:[{id:1,phase:'FINISHED'}],problems,submissions,truncated:false }) }
  const base = await serve(t,{client,planDir,now:()=>time})
  const endpoint = '/api/profile?handle=test_student'
  const first = await get(base,endpoint)
  assert.equal(first.source,'codeforces')
  assert.equal(first.meta.distinctProblems,10)
  const drill = first.path[0].problems[0]
  assert.ok(drill && first.meta.assignedIds.includes(drill.id))
  time += 60
  attempt(problems.find(p => '1-'+p.index === drill.id), time, 'OK')
  const second = await get(base,endpoint)
  assert.equal(second.meta.cutoff,first.meta.cutoff)
  assert.equal(second.meta.assignedAttempted,1)
  assert.ok(!second.path.some(stage => stage.problems.some(p => p.id === drill.id)))
  assert.deepEqual((await get(base,endpoint)).meta,second.meta)
})
