import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

/**
 * The theme: the reader's choice if they have made one, the system's
 * otherwise. index.html applies it before the first paint; this keeps it.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () =>
      (document.documentElement.getAttribute('data-theme') as Theme | null) ??
      'light',
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light'
    localStorage.setItem('theme', next)
    setTheme(next)
  }

  return { theme, toggleTheme }
}
