export type Theme = 'dark' | 'light' | 'system'
const KEY = 'keeper-theme'

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'system' ? saved : 'dark'
  } catch { return 'dark' }
}

const light = matchMedia('(prefers-color-scheme: light)')
export function applyTheme(theme = getTheme()) {
  const look = theme === 'system' ? (light.matches ? 'light' : 'dark') : theme
  document.documentElement.dataset.look = look
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', look === 'dark' ? '#121315' : '#f4f4f2')
}
export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme) } catch { /* private mode */ }
  applyTheme(theme)
}
light.addEventListener('change', () => applyTheme())
