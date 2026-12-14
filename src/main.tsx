import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { applyTheme } from './lib/theme'

applyTheme()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

// Installable PWA + offline fallback page. Production only (avoids stale caches while developing).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
