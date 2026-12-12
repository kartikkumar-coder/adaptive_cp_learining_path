import test from 'node:test'
import assert from 'node:assert/strict'
import {createApi} from '../api/server.mjs'
import {demo, scenarios} from './demo.mjs'
import {analyze} from '../engine/analyze.mjs'

test('demo has independent evidence and an unknown follow-up at baseline', () => {
  const view = analyze(demo())
  assert.equal(view.comparison.before.successPct, 20)
  assert.equal(view.comparison.deltaPp, null)
  assert.equal(view.path[0].topic, 'graphs')
})
test('new outcomes change the recommendation in both directions', () => {
  const positive = analyze(demo('progress'))
  const negative = analyze(demo('struggle'))
  assert.equal(positive.path[0].topic, 'shortest paths')
  assert.equal(positive.comparison.deltaPp, 80)
  assert.equal(negative.path[0].topic, 'graphs')
  assert.ok(negative.path[0].rating < 1200)
  assert.equal(negative.comparison.deltaPp, -20)
})
test('recommendations are fresh and the scenario label never drives the result', () => {
  for (const scenario of scenarios) {
    const input = demo(scenario)
    const out = analyze(input)
    assert.equal(out.source,'synthetic')
    assert.deepEqual(analyze({...input,scenario:'unknown'}).path,out.path)
    assert.equal(out.path.length,3)
    const ids = new Set(input.history.map(r => r.id))
    for (const step of out.path) {
      assert.ok(step.problems.length)
      for (const p of step.problems) {
        assert.ok(!ids.has(p.id))
        ids.add(p.id)
      }
    }
  }
})
test('loopback API delivers all three scenarios, rejects typos', async (t) => {
  const api = createApi()
  await new Promise((resolve,reject) => api.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(() => api.close())
  const url = 'http://127.0.0.1:' + api.address().port + '/api/demo?scenario='
  for (const s of scenarios) {
    const r = await fetch(url+s)
    assert.equal(r.status,200)
    assert.deepEqual(await r.json(),analyze(demo(s)))
  }
  assert.equal((await fetch(url+'oops')).status,400)
})
