import type { AnalysisReport, DemoScenario } from '../types/report'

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
  signal?: AbortSignal,
): Promise<AnalysisReport> {
  const params = new URLSearchParams({ handle: handle.trim() })
  return requestJson<AnalysisReport>(`/api/profile?${params.toString()}`, signal)
}
