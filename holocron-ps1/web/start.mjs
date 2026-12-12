import { preview } from 'vite'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createApi } from '../api/server.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const check = process.argv.includes('--check')
const api = createApi()
let web
async function stop() {
  api.close()
  if (web) await web.close()
}

try {
  api.listen(check ? 0 : 8787, '127.0.0.1')
  await once(api, 'listening')
  web = await preview({
    root,
    preview: {
      host: '127.0.0.1', port: check ? 5187 : 5173, strictPort: !check,
      ...(check ? { proxy: { '/api': { target: 'http://127.0.0.1:' + api.address().port } } } : {}),
    },
  })
  const url = 'http://127.0.0.1:' + web.httpServer.address().port
  const health = await fetch(url + '/api/health').then(r => r.json())
  if (!health.liveEngine) throw new Error('The live engine is unavailable.')
  console.log('Holocron is ready at ' + url)
  if (check) {
    const suite = spawn(process.execPath, ['--test', 'shared/check.test.mjs', 'engine/engine.test.mjs',
      'api/api.test.mjs', 'api/integration.test.mjs'], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: { ...process.env, HOLOCRON_WEB_URL: url },
      stdio: 'inherit',
    })
    const [code] = await once(suite, 'exit')
    process.exitCode = code ?? 1
    await stop()
  } else {
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  }
} catch (error) {
  console.error(error.message)
  await stop()
  process.exitCode = 1
}
