export type Theme = 'dark' | 'light' | 'system'
const KEY = 'keeper-theme'

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'system' ? saved : 'dark'
  } catch { return 'dark' }
}

export const PALETTES = [
  { value: 'midnight', label: 'Midnight', accent: '#7ab5ff', base: '#111a2e' },
  { value: 'violet', label: 'Violet', accent: '#b99dff', base: '#1f1633' },
  { value: 'volt', label: 'Volt', accent: '#c4f04c', base: '#131511' },
  { value: 'patina', label: 'Mint', accent: '#8cc7b5', base: '#24272b' },
] as const
export type Palette = (typeof PALETTES)[number]['value']
const PALETTE_KEY = 'keeper-palette'

export function getPalette(): Palette {
  try { return PALETTES.find((p) => p.value === localStorage.getItem(PALETTE_KEY))?.value ?? 'midnight' } catch { return 'midnight' }
}
export function setPalette(palette: Palette) {
  try { localStorage.setItem(PALETTE_KEY, palette) } catch { /* private mode */ }
  applyTheme(getTheme(), palette)
}

const light = matchMedia('(prefers-color-scheme: light)')
export function applyTheme(theme = getTheme(), palette = getPalette()) {
  const look = theme === 'system' ? (light.matches ? 'light' : 'dark') : theme
  document.documentElement.dataset.look = look
  document.documentElement.dataset.palette = palette
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())
}
export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme) } catch { /* private mode */ }
  applyTheme(theme)
}
light.addEventListener('change', () => applyTheme())
