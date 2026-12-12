import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient, ApiError } from './codeforces.mjs'
import { normalize } from './normalize.mjs'
import { createApi } from './server.mjs'
import { createProfiles } from './profiles.mjs'

const now = 1800000000
const contests = [
  { id: 1, phase: 'FINISHED', durationSeconds: 7200 },
  { id: 2, phase: 'CODING' },
  { id: 3, phase: 'FINISHED', durationSeconds: 7200 },
  { id: 4, phase: 'SYSTEM_TEST' }
]
function problem(index, contestId = 1) {
  return { contestId, index, name: 'Practice ' + index, tags: ['graphs'], rating: 1200 }
}
function sub(id, index, seconds, verdict = 'OK', kind = 'PRACTICE', contestId = 1) {
  return { id, contestId, problem: problem(index, contestId), creationTimeSeconds: now + seconds,
    author: { participantType: kind }, verdict }
}
function fixture(submissions) {
  return { submissions, contests, problems: ['A','B','C','D','E','F'].map(i => problem(i)), truncated: false }
}

test('groups chronological graded attempts, ignores later retries and preserves missing fields', () => {
  const a = sub(1, 'A', -600, 'WRONG_ANSWER', 'CONTESTANT')
  const u = sub(7, 'Z', -10)
  delete u.problem.rating
  const data = fixture([sub(3,'A',-100), a, a, sub(2,'A',-120), sub(4,'B',-40),
    sub(5,'C',-604800,'WRONG_ANSWER'), sub(6,'D',-1,'TESTING'), u,
    sub(8,'E',-30,'SUBMITTED'), sub(9,'F',-20,'FAILED')])
  data.problems[0].tags.push('shortest paths')
  const { history, catalog } = normalize(data, now, now - 200)
  assert.deepEqual(history.map(r => r.id), ['1-C','1-A','1-B','1-Z'])
  const [c, first, b, z] = history
  assert.equal(c.unresolved7d, true)
  assert.equal(first.mode, 'contest')
  assert.equal(first.period, 'before')
  assert.equal(first.topic, 'shortest paths')
  assert.deepEqual(first.tags, ['graphs','shortest paths'])
  assert.equal(first.retries, 1)
  assert.equal(first.retryMinutes, 8)
  assert.equal(b.period, 'after')
  assert.equal(b.retryMinutes, null)
  assert.equal(z.rating, null)
  assert.equal(catalog.length, 0)
})

test('removes active, unknown and unfinished contests including an ongoing virtual round', () => {
  const virtual = sub(1, 'A', -10, 'OK', 'VIRTUAL', 3)
  virtual.relativeTimeSeconds = 60
  const data = fixture([virtual, ...[2,4,5].map(id => sub(id,'A',-30,'OK','CONTESTANT',id))])
  data.problems.push(...[2,3,4,5].map(id => problem('Z',id)))
  const res = normalize(data, now)
  assert.deepEqual(res.history, [])
  assert.ok(res.catalog.every(p => p.id.startsWith('1-')))
  assert.equal(normalize(data, now + 8000).history[0].mode, 'contest')
  delete virtual.relativeTimeSeconds
  assert.equal(normalize(data, now).history.length, 0)
})

function fakeClient(reply, options = {}) {
  const calls = []
  let time = 0
  const client = createClient({
    now: () => time, wait: async ms => { time += ms },
    fetchFn: async (url, config) => {
      assert.equal(url.origin, 'https://codeforces.com')
      assert.ok(config.signal)
      assert.ok(!url.searchParams.has('includeSources'))
      const name = url.pathname.split('/').pop()
      const offset = Number(url.searchParams.get('from'))
      calls.push({ name, offset, time })
      const result = await reply(name, offset, calls.length)
      return result instanceof Response ? result : Response.json({ status: 'OK', result })
    }, ...options
  })
  return { client, calls, advance: ms => { time += ms } }
}

test('one queue spaces requests, retries transient errors, caches metadata and deduplicates pages', async () => {
  const {client, calls, advance} = fakeClient((name, from, i) => {
    if (i === 1) return new Response('', { status: 503 })
    if (name === 'user.status') return from === 1 ? [{id:3},{id:2}] : [{id:2}]
    return name === 'contest.list' ? contests : { problems: [problem('A')] }
  }, { pageSize: 2 })
  const [a,b] = await Promise.all([client.load('A_1'),client.load('B-2')])
  for (const r of [a,b]) {
    assert.equal(r.truncated, false)
    assert.deepEqual(r.submissions.map(s => s.id), [3,2])
  }
  assert.equal(calls.filter(c => c.offset === 3).length, 2)
  assert.equal(calls.filter(c => c.name === 'contest.list').length, 1)
  assert.equal(calls.filter(c => c.name === 'problemset.problems').length, 1)
  for (let i=1; i<calls.length; i++) assert.ok(calls[i].time - calls[i-1].time >= 2100)
  advance(6 * 60000)
  await client.load('A_1')
  assert.equal(calls.filter(c => c.name === 'contest.list').length, 2)
  assert.equal(calls.filter(c => c.name === 'problemset.problems').length, 1)
})

test('page limit is disclosed and permanent failures do not retry indefinitely', async () => {
  const capped = fakeClient(name => name === 'user.status' ? [{id:1}]
    : name === 'contest.list' ? contests : { problems: [problem('A')] }, { maxPages: 1, pageSize: 1 })
  assert.equal((await capped.client.load('user')).truncated, true)
  for (const [code, count, reply] of [
    [404, 1, () => Response.json({status:'FAILED',comment:'handle: User with handle test not found'}, {status:400})],
    [429, 2, () => Response.json({status:'FAILED',comment:'Call limit exceeded'})],
    [504, 2, () => {throw new DOMException('timeout','TimeoutError')}],
    [502, 2, () => new Response('<html>not JSON</html>')]
  ]) {
    const {client, calls} = fakeClient(reply)
    await assert.rejects(client.load('user'), {status:code})
    assert.equal(calls.length,count)
  }
})

// Stand-in for Codex 2. Exercises the exact HTTP report boundary without enabling the starter.
function analyzeLive({ handle, source, scenario, history, catalog }) {
  const count = period => history.filter(r => r.period === period && r.solved).length
  return { handle, source, scenario, nodes: [], edges: [], diagnosis: 'fixture', evidence: [],
    path: [{ problems: catalog.slice(0,2) }],
    comparison: { before: count('before'), after: count('after'), deltaPp: 0 } }
}
async function tempPlans(t) {
  const dir = await mkdtemp(join(tmpdir(), 'holocron-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
async function endpoint(t, options) {
  const api = createApi(options)
  await new Promise((resolve, reject) => api.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(() => api.close())
  return query => fetch('http://127.0.0.1:' + api.address().port + '/api/profile?' + query)
}

test('validates handles, returns explicit offline and upstream errors, never substitutes demo data', async t => {
  const gated = await endpoint(t, {analyzeLive: null})
  for (const q of ['','handle=','handle=a&handle=b','handle=x%2Fy','handle=%20','handle='+'a'.repeat(25)]) {
    assert.equal((await gated(q)).status,400)
  }
  assert.equal((await gated('handle=abc')).status,501)
  const planDir = await tempPlans(t)
  const get = await endpoint(t,{analyzeLive: input => ({...analyzeLive(input),path:[]}),planDir,client:{load: async h => {
    if (h === 'missing') throw new ApiError(404,'Handle not found')
    return fixture([])
  }}})
  assert.equal((await get('handle=nohistory')).status,422)
  const r = await get('handle=missing')
  assert.equal(r.status,404)
  assert.deepEqual(await r.json(), {error:'Handle not found'})
  assert.deepEqual(await readdir(planDir),[])
})

test('real HTTP shape, immutable baseline, cutoff, cross-period exclusion and repeat refresh across restarts', async t => {
  const planDir = await tempPlans(t)
  const data = fixture([sub(1,'A',-90,'WRONG_ANSWER'),sub(2,'B',-80)])
  let time = now
  const options = {analyzeLive,planDir,client:{load:async () => data},now:() => time}
  const get = await endpoint(t, options)
  const response = await get('handle=Test_1')
  assert.equal(response.status,200)
  const first = await response.json()
  assert.equal(first.source,'codeforces')
  assert.equal(first.scenario,'live')
  assert.equal(first.meta.cutoff,now)
  assert.deepEqual(first.meta.assignedIds,['1-C','1-D'])
  assert.equal(first.path[0].problems[0].url, 'https://codeforces.com/problemset/problem/1/C')
  const files = (await readdir(planDir)).filter(name => name.endsWith('.json'))
  assert.equal(files.length,1)
  const file = join(planDir,files[0])
  const initial = await readFile(file,'utf8')
  time += 100
  data.submissions.push(sub(3,'A',50),sub(4,'C',60),sub(5,'C',70))
  const refresh = createProfiles(options)
  const result = await refresh('test_1')
  assert.deepEqual(result.comparison,{before:1,after:1,deltaPp:0})
  assert.equal(result.meta.followUp,1)
  assert.equal(result.meta.assignedAttempted,1)
  assert.deepEqual(await refresh('test_1'),result)
  assert.equal(await readFile(file,'utf8'),initial)
  data.truncated = true
  const partial = await refresh('test_1')
  assert.equal(partial.meta.truncated,true)
  assert.equal(partial.comparison.deltaPp,null)
  assert.match(partial.evidence[0],/limit/)
})

test('concurrent reads share a single load and invalid recommendations are rejected', async t => {
  const planDir = await tempPlans(t)
  let calls = 0
  const client = {load:async () => { calls++; return fixture([sub(1,'A',-10)]) }}
  const profile = createProfiles({planDir, client, analyzeLive, now: () => now})
  await Promise.all([profile('user'),profile('user')])
  assert.equal(calls,1)
  const unsafe = createProfiles({planDir,client,now:()=>now,analyzeLive:input => ({
    ...analyzeLive(input), path:[{problems:[{id:'1-A'}]}]
  })})
  await assert.rejects(unsafe('other'),{status:502})
})

test('HTTP to mocked Codeforces adapter and back, including an empty placement profile', async t => {
  const planDir = await tempPlans(t)
  const {client} = fakeClient(name => {
    if (name === 'user.status') return []
    if (name === 'contest.list') return contests
    return {problems:[problem('B',2),problem('A')]}
  })
  const get = await endpoint(t, {client, planDir, analyzeLive, now: () => now})
  const r = await get('handle=New_Learner')
  assert.equal(r.status,200)
  const report = await r.json()
  assert.equal(report.meta.distinctProblems,0)
  assert.deepEqual(report.meta.assignedIds,['1-A'])
})

test('first objective stays comparable after the engine switches topics and the server restarts', async t => {
  const data = fixture([sub(1,'A',-300), sub(2,'B',-200,'WRONG_ANSWER'), sub(3,'C',-100,'WRONG_ANSWER')])
  let time = now
  const options = {planDir: await tempPlans(t), client: {load: async () => data}, now: () => time,
    analyzeLive(input) {
      const view = analyzeLive(input)
      const advanced = input.history.some(r => r.period === 'after')
      view.comparison = {topic: advanced ? 'shortest paths' : 'graphs',
        rating: advanced ? 1400 : 1200, mode:'practice'}
      return view
    }}
  const initial = await createProfiles(options)('student')
  assert.equal(initial.meta.firstPlanComparison.after.successPct,null)
  time += 500
  data.submissions.push(sub(4,'B',10),sub(5,'D',20),sub(6,'E',30),sub(7,'G',40,'OK','CONTESTANT'))
  const refresh = createProfiles(options)
  const partial = await refresh('student')
  assert.equal(partial.meta.firstPlanComparison.deltaPp,null)
  data.submissions.push(sub(8,'F',50))
  const result = await refresh('student')
  assert.equal(result.comparison.topic,'shortest paths')
  assert.deepEqual(result.meta.firstPlanComparison,{
    topic:'graphs',rating:1200,mode:'practice',
    before:{attempted:3,solved:1,successPct:33},
    after:{attempted:3,solved:3,successPct:100},
    assigned:{attempted:2,solved:2,successPct:100},deltaPp:67
  })
  data.truncated = true
  assert.equal((await refresh('student')).meta.firstPlanComparison.deltaPp,null)
})

test('offline reports survive restarts, stay per handle and never advance the plan', async t => {
  const planDir = await tempPlans(t)
  let time = now, calls = 0, status = 0
  const data = fixture([sub(1,'A',-50)])
  const options = {planDir, analyzeLive, now:()=>time, client:{load: async () => {
    calls++
    if (status) throw new ApiError(status,'upstream')
    return data
  }}}
  const get = await endpoint(t,options)
  assert.equal((await get('handle=user&offline=yes')).status,400)
  assert.equal((await get('handle=user&offline=1')).status,404)
  assert.equal(calls,0)
  const live = await get('handle=user')
  assert.equal(live.headers.get('x-profile-source'),'live')
  const original = await live.json()
  time += 100
  data.submissions.push(sub(2,'B',80))
  const restarted = await endpoint(t,options)
  const cached = await restarted('handle=USER&offline=1')
  assert.equal(cached.headers.get('x-profile-source'),'cached')
  const view = await cached.json()
  assert.equal(view.meta.ageSeconds,100)
  assert.equal(view.meta.stale,true)
  assert.equal(view.scenario,'live') // preserve the shared contract, use meta.stale for freshness
  assert.equal(view.meta.asOf,now)
  assert.deepEqual(view.comparison, original.comparison)
  assert.match(view.evidence[0],/Offline mode/)
  assert.equal((await restarted('handle=other&offline=1')).status,404)
  assert.equal(calls,1)
  for (status of [429,502,503,504]) {
    const result = await (await restarted('handle=user')).json()
    assert.equal(result.meta.cacheReason,status)
    assert.equal(result.meta.followUp,0)
    assert.equal(result.evidence.length,1)
    assert.equal(result.meta.cutoff,now)
  }
  status = 0
  const recovered = await (await restarted('handle=user')).json()
  assert.equal(recovered.meta.followUp,1)
  assert.equal(recovered.meta.stale,false)
  assert.equal((await (await restarted('handle=user&offline=1')).json()).meta.asOf,time)
  status = 404
  assert.equal((await restarted('handle=user')).status,404)
  assert.equal((await restarted('handle=user&offline=1')).status,404)
})

test('invalid or expired reports never conceal a failed import or engine error', async t => {
  const planDir = await tempPlans(t)
  let time = now
  const options = {planDir, analyzeLive, now:()=>time, client:{load:async () => fixture([sub(1,'A',-5)])}}
  await createProfiles(options)('user')
  const invalid = createProfiles({...options,analyzeLive:() => ({})})
  await assert.rejects(invalid('user'),{status:502})
  const offline = createProfiles({...options,client:{load:async()=>{throw new ApiError(503,'unavailable')}}})
  time += 86401
  await assert.rejects(offline('user'),{status:503})
  time = now
  const file = (await readdir(planDir)).find(f => f.endsWith('.report'))
  await writeFile(join(planDir,file),'{broken')
  await assert.rejects(offline('user'),{status:503})
})

test('Codeforces rate limits delay the next queued user as well as the retry', async () => {
  const { client, calls } = fakeClient((name,offset,n) => {
    if (n === 1) return new Response('',{status:429})
    if (name === 'user.status') return []
    return name === 'contest.list' ? contests : {problems:[problem('B')]}
  })
  await Promise.all([client.load('one'),client.load('two')])
  assert.ok(calls[1].time - calls[0].time >= 4200)
})
