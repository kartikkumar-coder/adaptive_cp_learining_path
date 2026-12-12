import { useEffect, useRef, useState } from 'react'
import { LogOut, ShieldCheck, ShieldAlert, X } from 'lucide-react'
import type { GoogleUser } from '../types/report'
import {
  exchangeGoogleCredential,
  getGoogleClientId,
  signOutGoogle,
} from '../services/googleAuth'

interface GoogleAuthControlProps {
  user: GoogleUser | null
  onUserChange: (user: GoogleUser | null) => void
}

export function GoogleAuthControl({ user, onUserChange }: GoogleAuthControlProps) {
  const clientId = getGoogleClientId()
  const buttonContainerRef = useRef<HTMLDivElement | null>(null)
  const setupDialogRef = useRef<HTMLDialogElement | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [gisReady, setGisReady] = useState(false)

  useEffect(() => {
    if (!clientId || user) return

    let cancelled = false
    const tryInit = () => {
      if (cancelled) return false
      const gsi = window.google?.accounts?.id
      if (!gsi || !buttonContainerRef.current) return false

      gsi.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response.credential) {
            setAuthError('Google sign-in did not return a credential.')
            return
          }
          try {
            setAuthError(null)
            const signedInUser = await exchangeGoogleCredential(response.credential)
            onUserChange(signedInUser)
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.')
          }
        },
      })

      buttonContainerRef.current.innerHTML = ''
      gsi.renderButton(buttonContainerRef.current, {
        theme: 'outline',
        size: 'medium',
        type: 'standard',
        shape: 'pill',
        text: 'signin_with',
      })
      setGisReady(true)
      return true
    }

    if (tryInit()) return

    const timer = window.setInterval(() => {
      if (tryInit()) {
        window.clearInterval(timer)
      }
    }, 250)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [clientId, user, onUserChange])

  const handleSignOut = async () => {
    await signOutGoogle(user?.email)
    onUserChange(null)
  }

  if (user) {
    return (
      <div className="auth-user-pill">
        {user.picture ? (
          <img
            src={user.picture}
            alt=""
            className="auth-avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="auth-avatar-fallback" aria-hidden="true">
            {(user.givenName || user.name || user.email).charAt(0).toUpperCase()}
          </span>
        )}
        <div className="auth-user-meta">
          <span className="auth-user-name">{user.givenName || user.name}</span>
          <span
            className="auth-verify-tag"
            title={
              user.verifiedByBackend
                ? 'Google ID token verified by backend'
                : 'Signed in via Google OIDC (backend session endpoint pending)'
            }
          >
            {user.verifiedByBackend ? (
              <>
                <ShieldCheck size={12} aria-hidden="true" />
                Verified
              </>
            ) : (
              <>
                <ShieldAlert size={12} aria-hidden="true" />
                OIDC
              </>
            )}
          </span>
        </div>
        <button
          type="button"
          className="btn-icon"
          onClick={handleSignOut}
          aria-label={`Sign out ${user.email}`}
          title="Sign out"
        >
          <LogOut size={15} aria-hidden="true" />
        </button>
      </div>
    )
  }

  if (!clientId) {
    return (
      <>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setupDialogRef.current?.showModal()}
        >
          <GoogleGIcon />
          Sign in with Google
        </button>

        <dialog
          ref={setupDialogRef}
          className="modal-dialog"
          aria-labelledby="google-setup-title"
        >
          <div className="modal-header">
            <h2 id="google-setup-title">Google Sign-In Setup</h2>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setupDialogRef.current?.close()}
              aria-label="Close dialog"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="modal-body">
            <p>
              Holocron uses industry-standard <strong>Google Identity Services (OIDC)</strong>.
              To enable live sign-in in this environment, configure your Web OAuth Client ID:
            </p>
            <ol className="setup-steps">
              <li>
                Create an OAuth 2.0 Web Client ID in Google Cloud Console and add{' '}
                <code>http://localhost:5173</code> to Authorized JavaScript origins.
              </li>
              <li>
                Copy <code>web/.env.example</code> to <code>web/.env</code> and set{' '}
                <code>VITE_GOOGLE_CLIENT_ID=your-client-id</code>.
              </li>
              <li>Restart the Vite dev server.</li>
            </ol>
            <p className="muted-note">
              You can still explore the full adaptive learning path and demo scenarios without signing in.
            </p>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setupDialogRef.current?.close()}
            >
              Got it
            </button>
          </div>
        </dialog>
      </>
    )
  }

  return (
    <div className="auth-gis-wrapper">
      <div ref={buttonContainerRef} className="gis-btn-slot" />
      {!gisReady && <span className="muted-note">Loading Google Sign-In…</span>}
      {authError && (
        <span className="auth-error-text" role="alert">
          {authError}
        </span>
      )}
    </div>
  )
}

function GoogleGIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  )
}
