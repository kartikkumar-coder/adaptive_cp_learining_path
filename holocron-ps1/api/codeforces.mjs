import { setTimeout as sleep } from 'node:timers/promises'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function validateHandle(handle) {
  if (
    typeof handle !== 'string' ||
    !/^[a-zA-Z0-9_.-]{1,24}$/.test(handle) ||
    !/[a-zA-Z0-9]/.test(handle)
  ) {
    throw new ApiError(
      400,
      'Enter one Codeforces handle using letters, digits, dots, hyphens or underscores.',
    )
  }
  return handle
}

// All methods and retries share one queue. Only the underlying network call holds the queue.
export function createClient({
  fetchFn = fetch,
  now = Date.now,
  wait = sleep,
  pageSize = 1000,
  maxPages = 10,
} = {}) {
  let tail = Promise.resolve()
  let nextStart = 0
  const cache = new Map()

  function request(url) {
    const task = tail.then(async () => {
      const delay = nextStart - now()
      if (delay > 0) await wait(delay)
      nextStart = now() + 2100
      let response
      try {
        response = await fetchFn(url, { signal: AbortSignal.timeout(10000), redirect: 'error' })
        if (response.status === 429)
          throw new ApiError(429, 'Codeforces is rate limiting requests. Try again shortly.')
        if (response.status >= 500)
          throw new ApiError(503, 'Codeforces is temporarily unavailable.')
        if (!response.ok && response.status !== 400)
          throw new ApiError(502, 'Codeforces refused the request.')
        const data = await response.json()
        if (data?.status === 'OK' && response.ok) return data.result
        if (/not found|no such handle/i.test(data?.comment))
          throw new ApiError(404, 'Codeforces handle not found.')
        if (/limit exceeded|too many requests/i.test(data?.comment))
          throw new ApiError(429, 'Codeforces request limit reached.')
        throw new ApiError(502, 'Codeforces returned an unexpected response.')
      } catch (e) {
        // A throttle applies to all learners sharing this queue, including calls already waiting.
        if (e instanceof ApiError && e.status === 429) nextStart = Math.max(nextStart, now() + 4200)
        if (e instanceof ApiError) throw e
        if (e.name === 'TimeoutError' || e.name === 'AbortError')
          throw new ApiError(504, 'Codeforces timed out.')
        throw new ApiError(502, 'Could not read Codeforces data. Check connectivity and retry.')
      }
    })
    tail = task.catch(() => {})
    return task
  }

  async function call(method, params = {}) {
    const url = new URL('https://codeforces.com/api/' + method)
    url.search = new URLSearchParams({ lang: 'en', ...params })
    try {
      return await request(url)
    } catch (e) {
      if (![429, 502, 503, 504].includes(e.status)) throw e
      return request(url)
    }
  }

  function cached(method, ttl, select, endpoint = method, params = {}) {
    const hit = cache.get(method)
    if (hit && hit.expires > now()) return hit.promise
    const entry = { expires: Infinity }
    entry.promise = call(endpoint, params)
      .then((result) => {
        const rows = select(result)
        if (!Array.isArray(rows) || !rows.length)
          throw new ApiError(502, 'Incomplete Codeforces metadata.')
        entry.expires = now() + ttl
        return rows
      })
      .catch((error) => {
        cache.delete(method)
        throw error
      })
    cache.set(method, entry)
    return entry.promise
  }

  // Always re-read the newest page to detect new attempts and virtual rounds.
  // Reuse only a recently checked tail with an identical page boundary.
  const tails = new Map()
  async function ratings(handle) {
    validateHandle(handle)
    const key = 'user.info:' + handle.toLowerCase()
    if (!cache.has(key) && cache.size >= 132) {
      for (const name of cache.keys())
        if (name.startsWith('user.info:')) {
          cache.delete(name)
          break
        }
    }
    const list = await cached(key, 300000, (r) => r, 'user.info', { handles: handle })
    const user = list.find((r) => r.handle?.toLowerCase() === handle.toLowerCase())
    return { rating: user?.rating ?? null, maxRating: user?.maxRating ?? null }
  }

  async function load(handle) {
    validateHandle(handle)
    const key = handle.toLowerCase()
    const prev = tails.get(key)
    let boundary,
      reused = false
    const unique = new Map()
    let truncated = true
    for (let page = 0; page < maxPages; page++) {
      const rows = await call('user.status', { handle, from: 1 + page * pageSize, count: pageSize })
      if (!Array.isArray(rows)) throw new ApiError(502, 'Invalid submission history.')
      for (const row of rows) {
        if (!Number.isSafeInteger(row?.id)) throw new ApiError(502, 'Invalid submission record.')
        if (!unique.has(row.id)) unique.set(row.id, row)
      }
      if (page === 0 && rows.length === pageSize) {
        boundary = rows.map((r) => r.id).join(',')
        if (prev && prev.expires > now() && prev.boundary === boundary) {
          for (const row of prev.rows) if (!unique.has(row.id)) unique.set(row.id, row)
          truncated = prev.truncated
          reused = true
          break
        }
      }
      if (rows.length < pageSize) {
        truncated = false
        break
      }
    }
    if (!reused) {
      tails.delete(key)
      const older = Array.from(unique.values()).slice(pageSize)
      if (
        older.length &&
        older.every((r) => r.verdict && !['TESTING', 'SUBMITTED'].includes(r.verdict))
      ) {
        if (tails.size >= 8) tails.delete(tails.keys().next().value)
        tails.set(key, { boundary, rows: older, expires: now() + 120000, truncated })
      }
    }
    const [contests, problems] = await Promise.all([
      cached('contest.list', 5 * 60000, (r) => r),
      cached('problemset.problems', 30 * 60000, (r) => r?.problems),
    ])
    return { submissions: [...unique.values()], contests, problems, truncated }
  }
  return { load, ratings }
}
