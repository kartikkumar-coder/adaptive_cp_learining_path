import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type ColorMode = 'light' | 'dark'
export type BackgroundStyle = 'minimal' | 'midnight' | 'aurora' | 'grid'

export interface ThemeContextValue {
  colorMode: ColorMode
  backgroundStyle: BackgroundStyle
  setColorMode: (mode: ColorMode) => void
  toggleColorMode: () => void
  setBackgroundStyle: (bg: BackgroundStyle) => void
}

const MODE_STORAGE_KEY = 'holocron.theme.mode.v1'
const BG_STORAGE_KEY = 'holocron.theme.bg.v1'

const VALID_MODES: ColorMode[] = ['light', 'dark']
const VALID_BACKGROUNDS: BackgroundStyle[] = ['minimal', 'midnight', 'aurora', 'grid']

function getInitialColorMode(): ColorMode {
  try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY)
    if (saved && VALID_MODES.includes(saved as ColorMode)) {
      return saved as ColorMode
    }
  } catch {
    // Ignore storage access issues
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

function getInitialBackground(): BackgroundStyle {
  try {
    const saved = localStorage.getItem(BG_STORAGE_KEY)
    if (saved && VALID_BACKGROUNDS.includes(saved as BackgroundStyle)) {
      return saved as BackgroundStyle
    }
  } catch {
    // Ignore storage access issues
  }
  return 'minimal'
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [colorMode, setColorModeState] = useState<ColorMode>(getInitialColorMode)
  const [backgroundStyle, setBackgroundStyleState] = useState<BackgroundStyle>(getInitialBackground)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', colorMode)
    try {
      localStorage.setItem(MODE_STORAGE_KEY, colorMode)
    } catch {
      // Ignore
    }
  }, [colorMode])

  useEffect(() => {
    document.documentElement.setAttribute('data-bg', backgroundStyle)
    try {
      localStorage.setItem(BG_STORAGE_KEY, backgroundStyle)
    } catch {
      // Ignore
    }
  }, [backgroundStyle])

  const setColorMode = useCallback((mode: ColorMode) => {
    setColorModeState(mode)
  }, [])

  const toggleColorMode = useCallback(() => {
    setColorModeState((prev) => (prev === 'light' ? 'dark' : 'light'))
  }, [])

  const setBackgroundStyle = useCallback((bg: BackgroundStyle) => {
    setBackgroundStyleState(bg)
  }, [])

  return (
    <ThemeContext.Provider
      value={{
        colorMode,
        backgroundStyle,
        setColorMode,
        toggleColorMode,
        setBackgroundStyle,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return ctx
}
