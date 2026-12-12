import type { GoogleUser } from '../types/report'

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string
            callback: (response: { credential?: string }) => void
            auto_select?: boolean
            cancel_on_tap_outside?: boolean
          }) => void
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black'
              size?: 'large' | 'medium' | 'small'
              type?: 'standard' | 'icon'
              shape?: 'rectangular' | 'pill' | 'circle' | 'square'
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
              logo_alignment?: 'left' | 'center'
              width?: number
            },
          ) => void
          disableAutoSelect: () => void
          revoke: (hint: string, callback?: () => void) => void
        }
      }
    }
  }
}

const SESSION_STORAGE_KEY = 'holocron.google.session.v1'

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const json = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join(''),
    )
    return JSON.parse(json) as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * Verifies the Google OIDC ID token with the backend if POST /api/auth/google is
 * implemented. Falls back gracefully to client-side OIDC payload decoding when
 * the backend auth route is not yet available (404 / 501), marking
 * verifiedByBackend = false so the integration state is always transparent.
 */
export async function exchangeGoogleCredential(credential: string): Promise<GoogleUser> {
  const decoded = decodeJwtPayload(credential)
  if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.email !== 'string') {
    throw new Error('Invalid Google ID token received.')
  }

  const clientUser: GoogleUser = {
    sub: decoded.sub,
    email: decoded.email,
    name: typeof decoded.name === 'string' ? decoded.name : decoded.email,
    picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
    givenName: typeof decoded.given_name === 'string' ? decoded.given_name : undefined,
    verifiedByBackend: false,
    idToken: credential,
  }

  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ credential }),
    })

    if (res.ok) {
      const data = (await res.json()) as { user?: Partial<GoogleUser> }
      if (data?.user && typeof data.user.email === 'string') {
        const verifiedUser: GoogleUser = {
          ...clientUser,
          ...data.user,
          verifiedByBackend: true,
        }
        saveStoredUser(verifiedUser)
        return verifiedUser
      }
    }
    // If 404 or 501, backend auth endpoint isn't wired yet; keep client OIDC session
    if (res.status === 404 || res.status === 501) {
      saveStoredUser(clientUser)
      return clientUser
    }
    // For 401/403 from backend, surface rejection
    if (res.status === 401 || res.status === 403) {
      throw new Error('Google sign-in was rejected by the server.')
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('rejected')) {
      throw err
    }
    // Network/proxy error when backend isn't running auth yet
  }

  saveStoredUser(clientUser)
  return clientUser
}

export async function restoreSession(): Promise<GoogleUser | null> {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'include',
    })
    if (res.ok) {
      const data = (await res.json()) as { user?: GoogleUser }
      if (data?.user?.email) {
        const verified = { ...data.user, verifiedByBackend: true }
        saveStoredUser(verified)
        return verified
      }
    }
  } catch {
    // Backend session route not active yet; check local session
  }

  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as GoogleUser
    return parsed?.email ? parsed : null
  } catch {
    return null
  }
}

export function saveStoredUser(user: GoogleUser): void {
  try {
    // Avoid storing raw idToken in sessionStorage longer than needed
    const { idToken: _omit, ...safeUser } = user
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(safeUser))
  } catch {
    // Ignore storage quota errors
  }
}

export async function signOutGoogle(email?: string): Promise<void> {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY)
  } catch {
    // Ignore
  }

  try {
    window.google?.accounts.id.disableAutoSelect()
    if (email) {
      window.google?.accounts.id.revoke(email)
    }
  } catch {
    // Ignore if GIS script not loaded
  }

  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
  } catch {
    // Ignore if backend logout route is not yet implemented
  }
}
