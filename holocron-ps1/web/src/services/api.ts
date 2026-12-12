import type { AnalysisReport, DemoScenario, NormalizedHealth } from '../types/report'

export type ApiErrorKind = 'not_implemented' | 'invalid_input' | 'offline' | 'server_error'

export class ApiError extends Error {
  readonly status: number
  readonly kind: ApiErrorKind

  constructor(message: string, status: number, kind: ApiErrorKind) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.kind = kind
  }
}

async function requestJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new ApiError(
      'Unable to reach the local Holocron API server. Make sure `node api/server.mjs` is running on port 8787.',
      0,
      'offline',
    )
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // Non-JSON error body
  }

  if (!response.ok) {
    const serverMessage =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed with status ${response.status}`

    const kind: ApiErrorKind =
      response.status === 501
        ? 'not_implemented'
        : response.status >= 400 && response.status < 500
          ? 'invalid_input'
          : 'server_error'

    throw new ApiError(serverMessage, response.status, kind)
  }

  if (!payload || typeof payload !== 'object' || !('path' in payload) || !Array.isArray(payload.path)) {
    throw new ApiError('Invalid report. Check that the frontend proxy reaches the API on port 8787.', 502, 'server_error')
  }
  return payload as T
}

export function fetchDemoReport(
  scenario: DemoScenario = 'baseline',
  signal?: AbortSignal,
): Promise<AnalysisReport> {
  const params = new URLSearchParams({ scenario })
  return requestJson<AnalysisReport>(`/api/demo?${params.toString()}`, signal)
}

export function fetchProfileReport(
  handle: string,
  options?: { offline?: boolean; signal?: AbortSignal },
): Promise<AnalysisReport> {
  const params = new URLSearchParams({ handle: handle.trim() })
  if (options?.offline) {
    params.set('offline', '1')
  }
  return requestJson<AnalysisReport>(`/api/profile?${params.toString()}`, options?.signal)
}

function readReadyFlag(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val
  if (val && typeof val === 'object' && 'ready' in val && typeof (val as { ready: unknown }).ready === 'boolean') {
    return (val as { ready: boolean }).ready
  }
  return null
}

export async function fetchHealthStatus(signal?: AbortSignal): Promise<NormalizedHealth> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })

    if (res.status === 404 || res.status === 501) {
      return {
        reachable: true,
        backendReady: null,
        engineReady: null,
        message: 'Health endpoint not yet implemented',
      }
    }

    let payload: Record<string, unknown> | null = null
    try {
      payload = (await res.json()) as Record<string, unknown>
    } catch {
      payload = null
    }

    const okFlag =
      payload && typeof payload.ok === 'boolean'
        ? payload.ok
        : payload && typeof payload.status === 'string'
          ? payload.status === 'ok' || payload.status === 'ready'
          : res.ok

    const backendReady = res.ok && !!payload && (readReadyFlag(payload.backend) ?? okFlag)
    const engineReady = backendReady && (readReadyFlag(payload?.liveEngine) ?? readReadyFlag(payload?.engine) ?? false)
    const message =
      payload && typeof payload.message === 'string'
        ? payload.message
        : payload && typeof payload.error === 'string'
          ? payload.error
          : null

    return {
      reachable: true,
      backendReady,
      engineReady,
      message,
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    return {
      reachable: false,
      backendReady: false,
      engineReady: false,
      message: 'API server unreachable',
    }
  }
}
