export type Theme = 'dark' | 'light'
const KEY = 'lifeos.theme'
export const getTheme = (): Theme => (localStorage.getItem(KEY) === 'light' ? 'light' : 'dark')
export function applyTheme(t: Theme = getTheme()) {
  document.documentElement.classList.toggle('dark', t === 'dark')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#1c1917' : '#fafaf9')
}
export function setTheme(t: Theme) { localStorage.setItem(KEY, t); applyTheme(t) }
