import { useEffect, useRef, useState } from 'react'
import { Check, Moon, Palette, Sun } from 'lucide-react'
import { useTheme, type BackgroundStyle } from '../context/ThemeContext'

const BG_OPTIONS: Array<{
  id: BackgroundStyle
  label: string
  description: string
}> = [
  { id: 'minimal', label: 'Minimal', description: 'Clean, distraction-free canvas' },
  { id: 'midnight', label: 'Midnight', description: 'Developer navy & subtle slate' },
  { id: 'aurora', label: 'Aurora', description: 'Soft atmospheric gradients' },
  { id: 'grid', label: 'Technical Grid', description: 'Subtle CP coordinate grid' },
]

export function ThemeControl() {
  const { colorMode, backgroundStyle, toggleColorMode, setBackgroundStyle } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const activeBg = BG_OPTIONS.find((b) => b.id === backgroundStyle) ?? BG_OPTIONS[0]

  return (
    <div className="theme-control-group" ref={containerRef}>
      <button
        type="button"
        className="btn btn-secondary btn-sm theme-toggle-btn"
        onClick={toggleColorMode}
        aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        title={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        <span className="theme-icon-wrap" aria-hidden="true">
          {colorMode === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </span>
      </button>

      <div className="bg-picker-wrap">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={`Background theme: ${activeBg.label}`}
          title="Change background theme"
        >
          <Palette size={15} aria-hidden="true" />
          <span className="hide-sm">{activeBg.label}</span>
        </button>

        {menuOpen && (
          <div className="theme-popover" role="menu" aria-label="Background themes">
            <div className="theme-popover-title">Background Style</div>
            {BG_OPTIONS.map((option) => {
              const isSelected = option.id === backgroundStyle
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  className={`theme-option ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => {
                    setBackgroundStyle(option.id)
                    setMenuOpen(false)
                  }}
                >
                  <span className={`theme-swatch swatch-${option.id}`} aria-hidden="true" />
                  <span className="theme-option-text">
                    <span className="theme-option-label">{option.label}</span>
                    <span className="theme-option-desc">{option.description}</span>
                  </span>
                  {isSelected && <Check size={14} className="theme-check" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
